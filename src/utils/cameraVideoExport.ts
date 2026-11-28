/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GIFEncoder, quantize, applyPalette } from 'gifenc';
import { Muxer as Mp4Muxer, ArrayBufferTarget as Mp4ArrayBufferTarget } from 'mp4-muxer';
import { Muxer as WebmMuxer, ArrayBufferTarget as WebmArrayBufferTarget } from 'webm-muxer';
import { CameraExportConfig, CameraExportFormat, CameraExportResolution } from '../types/voxel';

export interface CameraExportDimensions {
  width: number;
  height: number;
}

/**
 * Returns codec-friendly even output dimensions for MP4/WebM/GIF exports.
 * GIF is capped at 640px max edge for fast encoding & shareable file sizes.
 */
export function getCameraExportDimensions(
  resolution: CameraExportResolution,
  format: CameraExportFormat
): CameraExportDimensions {
  let w = 1280;
  let h = 720;
  switch (resolution) {
    case '1080p':
      w = 1920;
      h = 1080;
      break;
    case '1:1':
      w = 1080;
      h = 1080;
      break;
    case '9:16':
      w = 1080;
      h = 1920;
      break;
    case '720p':
    default:
      w = 1280;
      h = 720;
      break;
  }

  if (format === 'gif') {
    const maxEdge = resolution === '1080p' ? 640 : 540;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    w = Math.max(64, Math.round((w * scale) / 2) * 2);
    h = Math.max(64, Math.round((h * scale) / 2) * 2);
  }

  // Ensure even dimensions for H.264 / VP9 chroma subsampling
  w = Math.max(64, w - (w % 2));
  h = Math.max(64, h - (h % 2));
  return { width: w, height: h };
}

export interface CameraFrameEncoder {
  actualExtension: 'mp4' | 'webm' | 'gif';
  mimeType: string;
  addFrame: (canvas: HTMLCanvasElement, frameIndex: number, fps: number) => Promise<void>;
  finalize: () => Promise<Blob>;
  abort: () => void;
}

async function pickSupportedVideoCodec(
  candidates: { codec: string; muxerCodec: string }[],
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<{ codec: string; muxerCodec: string } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  for (const cand of candidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) return cand;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Creates a deterministic, frame-by-frame video/GIF encoder:
 * - GIF: pure JS GIF89a via `gifenc` (quantize + applyPalette + LZW)
 * - MP4: WebCodecs H.264 + `mp4-muxer` (falls back cleanly to MediaRecorder if WebCodecs H.264 unavailable)
 * - WebM: WebCodecs VP9/VP8 + `webm-muxer` (falls back cleanly to MediaRecorder if WebCodecs unavailable)
 */
export async function createCameraFrameEncoder(
  config: CameraExportConfig,
  width: number,
  height: number
): Promise<CameraFrameEncoder> {
  const fps = config.fps;

  // 1. Animated GIF (.gif)
  if (config.format === 'gif') {
    const gif = GIFEncoder();
    const delayMs = Math.max(20, Math.round(1000 / Math.min(fps, 30)));
    const repeat = config.loop ? 0 : -1;

    return {
      actualExtension: 'gif',
      mimeType: 'image/gif',
      addFrame: async (canvas) => {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        const imgData = ctx.getImageData(0, 0, width, height);
        const palette = quantize(imgData.data, 256, { format: 'rgb565' });
        const indexed = applyPalette(imgData.data, palette, 'rgb565');
        gif.writeFrame(indexed, width, height, {
          palette,
          delay: delayMs,
          repeat,
        });
      },
      finalize: async () => {
        gif.finish();
        const bytes = gif.bytes();
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return new Blob([copy.buffer], { type: 'image/gif' });
      },
      abort: () => {
        // nothing external to close
      },
    };
  }

  const pixelRate = width * height * fps;
  const targetBitrate = Math.max(2_500_000, Math.min(14_000_000, Math.round(pixelRate * 0.14)));

  // 2. MP4 (H.264 via WebCodecs + mp4-muxer)
  if (config.format === 'mp4') {
    const supported = await pickSupportedVideoCodec(
      [
        { codec: 'avc1.640028', muxerCodec: 'avc' },
        { codec: 'avc1.4d002a', muxerCodec: 'avc' },
        { codec: 'avc1.420028', muxerCodec: 'avc' },
        { codec: 'avc1.42001f', muxerCodec: 'avc' },
      ],
      width,
      height,
      fps,
      targetBitrate
    );

    if (supported) {
      const target = new Mp4ArrayBufferTarget();
      const muxer = new Mp4Muxer({
        target,
        video: {
          codec: 'avc',
          width,
          height,
        },
        fastStart: 'in-memory',
      });

      let encoderError: Error | null = null;
      const encoder = new VideoEncoder({
        output: (chunk, meta) => {
          muxer.addVideoChunk(chunk, meta);
        },
        error: (err) => {
          encoderError = err instanceof Error ? err : new Error(String(err));
        },
      });

      encoder.configure({
        codec: supported.codec,
        width,
        height,
        bitrate: targetBitrate,
        framerate: fps,
        avc: { format: 'avc' },
      });

      const frameDurationUs = Math.round(1_000_000 / fps);

      return {
        actualExtension: 'mp4',
        mimeType: 'video/mp4',
        addFrame: async (canvas, frameIndex) => {
          if (encoderError) throw encoderError;
          // Backpressure guard so memory never spikes on high-res exports
          while (encoder.encodeQueueSize > 8) {
            await new Promise(r => setTimeout(r, 8));
            if (encoderError) throw encoderError;
          }
          const timestampUs = frameIndex * frameDurationUs;
          const frame = new VideoFrame(canvas, {
            timestamp: timestampUs,
            duration: frameDurationUs,
          });
          try {
            encoder.encode(frame, { keyFrame: frameIndex % (fps * 2) === 0 });
          } finally {
            frame.close();
          }
        },
        finalize: async () => {
          if (encoderError) throw encoderError;
          await encoder.flush();
          encoder.close();
          muxer.finalize();
          return new Blob([target.buffer], { type: 'video/mp4' });
        },
        abort: () => {
          try {
            if (encoder.state !== 'closed') encoder.close();
          } catch {
            // ignore
          }
        },
      };
    }
  }

  // 3. WebM (VP9 / VP8 via WebCodecs + webm-muxer)
  const webmSupported = await pickSupportedVideoCodec(
    [
      { codec: 'vp09.00.10.08', muxerCodec: 'V_VP9' },
      { codec: 'vp8', muxerCodec: 'V_VP8' },
    ],
    width,
    height,
    fps,
    targetBitrate
  );

  if (webmSupported) {
    const target = new WebmArrayBufferTarget();
    const muxer = new WebmMuxer({
      target,
      video: {
        codec: webmSupported.muxerCodec as 'V_VP9' | 'V_VP8',
        width,
        height,
        frameRate: fps,
      },
    });

    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure({
      codec: webmSupported.codec,
      width,
      height,
      bitrate: targetBitrate,
      framerate: fps,
    });

    const frameDurationUs = Math.round(1_000_000 / fps);

    return {
      actualExtension: 'webm',
      mimeType: 'video/webm',
      addFrame: async (canvas, frameIndex) => {
        if (encoderError) throw encoderError;
        while (encoder.encodeQueueSize > 8) {
          await new Promise(r => setTimeout(r, 8));
          if (encoderError) throw encoderError;
        }
        const timestampUs = frameIndex * frameDurationUs;
        const frame = new VideoFrame(canvas, {
          timestamp: timestampUs,
          duration: frameDurationUs,
        });
        try {
          encoder.encode(frame, { keyFrame: frameIndex % (fps * 2) === 0 });
        } finally {
          frame.close();
        }
      },
      finalize: async () => {
        if (encoderError) throw encoderError;
        await encoder.flush();
        encoder.close();
        muxer.finalize();
        return new Blob([target.buffer], { type: 'video/webm' });
      },
      abort: () => {
        try {
          if (encoder.state !== 'closed') encoder.close();
        } catch {
          // ignore
        }
      },
    };
  }

  // 4. Universal MediaRecorder Fallback (if WebCodecs is unavailable in the browser)
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support WebCodecs or MediaRecorder video encoding. Try exporting as Animated GIF.');
  }

  const recordCanvas = document.createElement('canvas');
  recordCanvas.width = width;
  recordCanvas.height = height;
  const recordCtx = recordCanvas.getContext('2d');
  if (!recordCtx || typeof recordCanvas.captureStream !== 'function') {
    throw new Error('Canvas stream capture is unavailable in this browser.');
  }

  const preferMp4 = config.format === 'mp4';
  let mimeType = 'video/webm';
  let actualExtension: 'mp4' | 'webm' = 'webm';
  if (preferMp4 && MediaRecorder.isTypeSupported('video/mp4;codecs=avc1')) {
    mimeType = 'video/mp4;codecs=avc1';
    actualExtension = 'mp4';
  } else if (preferMp4 && MediaRecorder.isTypeSupported('video/mp4')) {
    mimeType = 'video/mp4';
    actualExtension = 'mp4';
  } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp9')) {
    mimeType = 'video/webm;codecs=vp9';
  } else if (MediaRecorder.isTypeSupported('video/webm;codecs=vp8')) {
    mimeType = 'video/webm;codecs=vp8';
  }

  const stream = recordCanvas.captureStream(fps);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: targetBitrate });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start();

  const frameDelayMs = Math.max(12, Math.round(1000 / fps));

  return {
    actualExtension,
    mimeType,
    addFrame: async (canvas) => {
      recordCtx.clearRect(0, 0, width, height);
      recordCtx.drawImage(canvas, 0, 0, width, height);
      await new Promise(r => setTimeout(r, frameDelayMs));
    },
    finalize: async () => {
      const blob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        if (recorder.state !== 'inactive') recorder.stop();
        else resolve(new Blob(chunks, { type: mimeType }));
      });
      stream.getTracks().forEach(t => t.stop());
      return blob;
    },
    abort: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      stream.getTracks().forEach(t => t.stop());
    },
  };
}
