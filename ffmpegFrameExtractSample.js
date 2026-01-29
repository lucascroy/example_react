// Sample extracted from CreationStoriLocation: ffmpeg-based frame extraction pipeline.
// Dependencies are passed in to keep this snippet copy/paste-friendly.

/**
 * Execute an FFmpeg command asynchronously and return its output.
 * @param {string} command
 * @param {object} deps
 * @param {object} deps.FFmpegKit
 * @param {object} deps.FFmpegKitConfig
 * @param {object} deps.ReturnCode
 * @returns {Promise<string>}
 */
export const executeFFmpegCommand = (command, { FFmpegKit, FFmpegKitConfig, ReturnCode }) => {
  return new Promise((resolve, reject) => {
    FFmpegKit.executeAsync(command, async (session) => {
      const returnCode = await session.getReturnCode();
      if (returnCode == null) return;

      const state = FFmpegKitConfig.sessionStateToString(await session.getState());
      const output = await session.getOutput();

      if (!ReturnCode.isSuccess(returnCode)) {
        reject(`FFMPEGKIT failed: state=${state}, rc=${returnCode}, output=${output}`);
      } else {
        resolve(output);
      }
    });
  });
};

/**
 * Extracts first frame + sampled frames from a video using FFmpeg.
 * NOTE: This is adapted to be copy-paste friendly; pass in platform/deps/paths.
 *
 * @param {string} filePath
 * @param {object} deps
 * @param {object} deps.Platform
 * @param {object} deps.RNFS
 * @param {object} deps.FFmpegKit
 * @param {object} deps.FFmpegKitConfig
 * @param {object} deps.ReturnCode
 * @param {Function} deps.checkAndCreateDir
 * @param {Function} deps.framesFailedAlert
 * @param {string} deps.framePath
 * @param {string|number} deps.savedTimeStamp
 * @param {number} deps.MAXFRAMES
 */
export const ffmpegExecute = async (filePath, deps) => {
  const {
    Platform,
    RNFS,
    FFmpegKit,
    FFmpegKitConfig,
    ReturnCode,
    checkAndCreateDir,
    framesFailedAlert,
    framePath,
    savedTimeStamp,
    MAXFRAMES,
  } = deps;

  if (Platform.OS === "android") {
    const contentUri = filePath;
    const newFilePath = `${RNFS.DocumentDirectoryPath}/tempfile_${savedTimeStamp}.mp4`;
    try {
      await RNFS.copyFile(contentUri, `file://${newFilePath}`);
      filePath = newFilePath;
    } catch (error) {
      framesFailedAlert("Initializing filepath");
      return;
    }
  }

  if (!await checkAndCreateDir(framePath)) {
    framesFailedAlert("Failed to create frame directory");
    return;
  }

  const firstFrameOutputPath = `${framePath}/t${savedTimeStamp}out1.jpg`;
  const ffmpegFirstFrameCommand =
    `-i ${filePath} -vf "select=eq(n\\,0)" -frames:v 1 ${firstFrameOutputPath}`;

  try {
    await executeFFmpegCommand(ffmpegFirstFrameCommand, { FFmpegKit, FFmpegKitConfig, ReturnCode });
  } catch (error) {
    framesFailedAlert(error);
    return;
  }

  const ffmpegFrameCountCommand = `-i ${filePath} -map 0:v:0 -c copy -hide_banner -f null -`;
  let numberFrames = "0";
  try {
    const output = String(await executeFFmpegCommand(ffmpegFrameCountCommand, { FFmpegKit, FFmpegKitConfig, ReturnCode }));
    const matches = output.match(/frame=\s*(\d+)/g);
    if (!matches) {
      framesFailedAlert("Failed to extract frame count from FFmpeg output");
      return;
    }
    const frameNumbers = matches.map(match => match.match(/frame=\s*(\d+)/)[1]);
    numberFrames = frameNumbers[frameNumbers.length - 1];
  } catch (error) {
    framesFailedAlert(`frame count extraction: ${error.toString()}`);
    return;
  }

  if (numberFrames === "0") {
    framesFailedAlert("Failed to get frame count");
    return;
  }

  const ffmpegFrameExtractCommand =
    `-i ${filePath} -vf "select='not(mod(n-1,floor((${numberFrames}-1)/${MAXFRAMES})))', scale=-1:ih/2" -vsync 0 ${framePath}/t${savedTimeStamp}out%1d.jpg`;

  try {
    await executeFFmpegCommand(ffmpegFrameExtractCommand, { FFmpegKit, FFmpegKitConfig, ReturnCode });
  } catch (error) {
    framesFailedAlert();
  }
};
