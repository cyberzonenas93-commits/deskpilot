import { createRequire } from "node:module";
import jpeg from "jpeg-js";
import pngPackage from "pngjs";

const { PNG } = pngPackage;
const require = createRequire(import.meta.url);

let wrtcModule = null;

function getWrtc() {
  if (!wrtcModule) {
    wrtcModule = require("@roamhq/wrtc");
  }

  return wrtcModule;
}

export function createNodePeerConnection(configuration = {
  iceServers: []
}) {
  const { RTCPeerConnection } = getWrtc();

  return new RTCPeerConnection(configuration);
}

export function createNodeSessionDescription(description) {
  const { RTCSessionDescription } = getWrtc();

  return new RTCSessionDescription(description);
}

export function createNodeIceCandidate(candidate) {
  const { RTCIceCandidate } = getWrtc();

  return new RTCIceCandidate(candidate);
}

export function createNodeVideoSource() {
  const { nonstandard } = getWrtc();
  const { RTCVideoSource } = nonstandard;

  return new RTCVideoSource({
    isScreencast: true
  });
}

export function decodeFrameBufferToI420Frame({
  fileBuffer,
  contentType = "image/jpeg"
}) {
  const { nonstandard } = getWrtc();
  const { rgbaToI420 } = nonstandard;
  const rgbaFrame = decodeFrameBufferToRgbaFrame({
    fileBuffer,
    contentType
  });
  const i420Frame = {
    width: rgbaFrame.width,
    height: rgbaFrame.height,
    data: new Uint8ClampedArray(Math.ceil(rgbaFrame.width * rgbaFrame.height * 1.5))
  };

  rgbaToI420(rgbaFrame, i420Frame);

  return i420Frame;
}

export async function applyNodeSenderProfile({
  sender,
  transportProfile
}) {
  if (!sender || typeof sender.getParameters !== "function" || typeof sender.setParameters !== "function") {
    return false;
  }

  const parameters = sender.getParameters() || {};
  const encodings = parameters.encodings?.length
    ? parameters.encodings
    : [{}];

  parameters.encodings = encodings.map((encoding) => ({
    ...encoding,
    maxBitrate: transportProfile.maxBitrateKbps * 1000,
    maxFramerate: transportProfile.targetFps,
    scaleResolutionDownBy: transportProfile.resolutionScale
  }));

  try {
    await sender.setParameters(parameters);
    return true;
  } catch (error) {
    return false;
  }
}

function decodeFrameBufferToRgbaFrame({
  fileBuffer,
  contentType
}) {
  if (String(contentType).toLowerCase().includes("png")) {
    const decoded = PNG.sync.read(fileBuffer);

    return {
      width: decoded.width,
      height: decoded.height,
      data: toClampedArray(decoded.data)
    };
  }

  const decoded = jpeg.decode(fileBuffer, {
    useTArray: true,
    formatAsRGBA: true
  });

  return {
    width: decoded.width,
    height: decoded.height,
    data: toClampedArray(decoded.data)
  };
}

function toClampedArray(data) {
  return data instanceof Uint8ClampedArray
    ? data
    : new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
}
