import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from "firebase/auth";
import { getDownloadURL, ref as createStorageRef, uploadBytes } from "firebase/storage";

import {
  createEnvelope,
  createTransportMessage,
  createTransportUrl,
  normalizeTransportProtocol,
  parseTransportMessage,
  resolveTransportIceServers
} from "../../../packages/protocol/src/index.js";
import {
  createClientAuth,
  createClientFirestore,
  createFirestoreAccountSync,
  createFirebaseClientApp,
  createClientStorage,
  createOwnerUploadPlan,
  ensureFirestoreAccountBootstrap,
  queuePromptRequest,
  resolveOwnerDownloadTarget,
  writeFirestoreAccountProfile,
  writeFirestoreAppSettings,
  writeFirestoreUpload
} from "../../../packages/sync-engine/src/index.js";

import {
  pickFeaturedSession,
  pickRemoteControlSession,
  readBrowserRuntimeConfig,
  renderBrowserRuntimeView
} from "./browser-runtime.js";

const state = {
  account: null,
  auth: null,
  authFlow: createInitialAuthFormState(),
  authState: "loading",
  busyAction: null,
  errorMessage: null,
  firestore: null,
  prompt: {
    isSubmitting: false,
    hasCustomMode: false,
    lastQueueItemId: null,
    promptMode: "guided",
    promptText: "",
    selectedDeviceId: null,
    submitError: null
  },
  storage: null,
  upload: createInitialUploadState(),
  runtimeConfig: null,
  route: globalThis.location?.pathname || "/",
  remoteControl: createInitialRemoteControlState(),
  remotePingTimer: null,
  remoteReconnectTimer: null,
  settingsForm: createInitialSettingsFormState(),
  stopAccountSync: null,
  syncSnapshot: null,
  user: null,
  viewerPendingIceCandidates: [],
  viewerControlChannel: null,
  viewerPeerConnection: null,
  viewerRemoteStream: null,
  viewerSocket: null
};

const root = globalThis.document?.querySelector("[data-deskpilot-root]");

if (root) {
  root.addEventListener("click", handleRootClick);
  root.addEventListener("change", handleRootInput);
  root.addEventListener("input", handleRootInput);
  root.addEventListener("pointermove", handleRemotePointerMove);
  root.addEventListener("pointerdown", handleRemotePointerDown);
  root.addEventListener("pointerup", handleRemotePointerUp);
  root.addEventListener("wheel", handleRemoteWheel, {
    passive: false
  });
  root.addEventListener("keydown", handleRemoteKeyDown);
  root.addEventListener("keyup", handleRemoteKeyUp);
  globalThis.addEventListener?.("popstate", handlePopState);
  void startBrowserApp();
}

async function startBrowserApp() {
  render();

  try {
    const config = readBrowserRuntimeConfig(globalThis);
    state.runtimeConfig = config;
    const app = createFirebaseClientApp({ config });
    state.firestore = createClientFirestore({
      app,
      config
    });
    state.storage = createClientStorage({
      app,
      config
    });
    state.auth = createClientAuth({
      app,
      config
    });

    onAuthStateChanged(
      state.auth,
      (user) => {
        void handleAuthStateChange(user);
      },
      (error) => {
        state.busyAction = null;
        state.authState = "auth_error";
        state.errorMessage = simplifyAuthError(error);
        render();
      }
    );
  } catch (error) {
    state.authState = "auth_error";
    state.errorMessage = simplifyAuthError(error);
    render();
  }
}

async function handleAuthStateChange(user) {
  state.user = user;
  state.busyAction = null;
  state.errorMessage = null;
  state.authFlow.successMessage = null;

  if (!user) {
    clearAccountSync();
    state.account = null;
    state.authFlow = {
      ...state.authFlow,
      password: "",
      confirmPassword: ""
    };
    state.prompt = createInitialPromptState();
    state.settingsForm = createInitialSettingsFormState();
    state.syncSnapshot = null;
    state.upload = createInitialUploadState();
    state.authState = "signed_out";
    ensureAuthRouteForSignedOutState();
    render();
    return;
  }

  ensureHomeRouteForSignedInState();

  state.authState = "loading";
  render();

  try {
    await ensureFirestoreAccountBootstrap({
      accountId: user.uid,
      user: {
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL
      },
      firestore: state.firestore
    });

    const accountSync = createFirestoreAccountSync({
      accountId: user.uid,
      firestore: state.firestore
    });
    const unsubscribe = accountSync.subscribe((snapshot) => {
      state.syncSnapshot = snapshot;
      state.account = snapshot.account || fallbackAccountFromSnapshot({
        user,
        snapshot
      });
      state.prompt.selectedDeviceId = resolveLivePromptDeviceId({
        devices: snapshot.devices,
        selectedDeviceId: state.prompt.selectedDeviceId
      });
      applyAccountDefaultsToPrompt(snapshot.account);
      state.upload.selectedDeviceId = resolveLivePromptDeviceId({
        devices: snapshot.devices,
        selectedDeviceId: state.upload.selectedDeviceId
      });
      syncSettingsFormWithAccount(snapshot.account);
      state.authState = shouldShowSignedInShell(snapshot) ? "signed_in" : "loading";
      render();
    });
    clearAccountSync();
    const stopListening = accountSync.start();
    state.stopAccountSync = () => {
      unsubscribe();
      stopListening();
      accountSync.stop();
    };

    await accountSync.syncOnce();
  } catch (error) {
    state.authState = "auth_error";
    state.errorMessage = simplifyAuthError(error);
    render();
  }
}

async function handleRootClick(event) {
  const link = event.target.closest("a[href]");

  if (link && shouldHandleBrowserNavigation(link)) {
    event.preventDefault();
    const nextPath = link.getAttribute("href");

    if (nextPath && nextPath !== state.route) {
      globalThis.history?.pushState({}, "", nextPath);
      state.route = globalThis.location?.pathname || nextPath;
      render();
    }
    return;
  }

  const button = event.target.closest("[data-action]");

  if (!button || !state.auth) {
    return;
  }

  const { action } = button.dataset;

  if (action === "sign-in") {
    await runBusyAction("sign_in", async () => {
      if (readBrowserRuntimeConfig(globalThis).useEmulator) {
        await signInAnonymously(state.auth);
        return;
      }

      await signInWithPopup(state.auth, new GoogleAuthProvider());
    });
  }

  if (action === "sign-in-email") {
    const credentials = validateAuthForm("login");

    if (!credentials) {
      return;
    }

    await runBusyAction("sign_in_email", async () => {
      await signInWithEmailAndPassword(state.auth, credentials.email, credentials.password);
    });
  }

  if (action === "sign-up-email") {
    const credentials = validateAuthForm("signup");

    if (!credentials) {
      return;
    }

    await runBusyAction("sign_up_email", async () => {
      const credential = await createUserWithEmailAndPassword(state.auth, credentials.email, credentials.password);

      if (credentials.displayName) {
        await updateProfile(credential.user, {
          displayName: credentials.displayName
        });
      }

      state.authFlow = {
        ...state.authFlow,
        displayName: credentials.displayName,
        successMessage: null
      };
    });
  }

  if (action === "reset-password") {
    const credentials = validateAuthForm("forgot");

    if (!credentials) {
      return;
    }

    await runBusyAction("reset_password", async () => {
      await sendPasswordResetEmail(state.auth, credentials.email);
      state.authState = "signed_out";
      state.errorMessage = null;
      state.authFlow = {
        ...state.authFlow,
        password: "",
        confirmPassword: "",
        successMessage: `DeskPilot sent a password reset link to ${credentials.email}.`
      };
      navigateToRoute("/login/", {
        replace: true
      });
    });
  }

  if (action === "sign-out") {
    await runBusyAction("sign_out", async () => {
      await signOut(state.auth);
    });
  }

  if (action === "submit-prompt") {
    await submitLivePrompt();
  }

  if (action === "save-settings") {
    await submitSettingsSave();
  }

  if (action === "submit-upload") {
    await submitLiveUpload();
  }

  if (action === "download-upload") {
    await openLiveUpload(button.dataset.uploadId || null);
  }

  if (action === "start-remote-control") {
    await startRemoteControlSession();
  }
}

function handleRootInput(event) {
  const input = event.target.closest("[data-input]");

  if (!input) {
    return;
  }

  const { input: inputName } = input.dataset;

  if (inputName === "selected-device") {
    state.prompt.selectedDeviceId = input.value || null;
    state.prompt.submitError = null;
    render();
  }

  if (inputName === "prompt-mode") {
    state.prompt.promptMode = input.value || "guided";
    state.prompt.hasCustomMode = true;
    state.prompt.submitError = null;
    render();
  }

  if (inputName === "auth-name") {
    state.authFlow.displayName = input.value;
    clearAuthFeedback();
  }

  if (inputName === "auth-email") {
    state.authFlow.email = input.value;
    clearAuthFeedback();
  }

  if (inputName === "auth-password") {
    state.authFlow.password = input.value;
    clearAuthFeedback();
  }

  if (inputName === "auth-confirm-password") {
    state.authFlow.confirmPassword = input.value;
    clearAuthFeedback();
  }

  if (inputName === "prompt-text") {
    state.prompt.promptText = input.value;
    state.prompt.submitError = null;
  }

  if (inputName === "upload-device") {
    state.upload.selectedDeviceId = input.value || null;
    state.upload.downloadError = null;
    state.upload.lastDownloadedName = null;
    state.upload.uploadError = null;
    state.upload.lastUploadedName = null;
    render();
  }

  if (inputName === "upload-file") {
    const [file = null] = input.files || [];
    state.upload.pendingFile = file;
    state.upload.pendingFileName = file?.name || null;
    state.upload.downloadError = null;
    state.upload.lastDownloadedName = null;
    state.upload.uploadError = null;
    state.upload.lastUploadedName = null;
    render();
  }

  if (inputName === "remote-quality-mode") {
    state.remoteControl = {
      ...state.remoteControl,
      qualityMode: input.value || "balanced"
    };

    sendRemoteTransportMessage({
      type: "transport_quality",
      body: {
        sessionId: state.remoteControl.sessionId,
        qualityMode: state.remoteControl.qualityMode
      }
    });

    render();
  }

  if (inputName === "settings-display-name") {
    state.settingsForm.displayName = input.value;
    markSettingsDirty();
  }

  if (inputName === "settings-account-label") {
    state.settingsForm.accountLabel = input.value;
    markSettingsDirty();
  }

  if (inputName === "settings-prompt-mode") {
    state.settingsForm.defaultPromptMode = input.value || "guided";
    markSettingsDirty();
    render();
  }

  if (inputName === "settings-prompt-tone") {
    state.settingsForm.promptTone = input.value || "plain_english";
    markSettingsDirty();
    render();
  }

  if (inputName === "settings-permissions-notice") {
    state.settingsForm.permissionsNoticeAccepted = input.value !== "false";
    markSettingsDirty();
    render();
  }
}

function handleRemotePointerMove(event) {
  if (!shouldSendPointerMove(event)) {
    return;
  }

  const mappedEvent = mapRemotePointerEvent(event, "pointer_move");

  if (!mappedEvent) {
    return;
  }

  state.remoteControl.lastPointerMoveAt = Date.now();
  sendRemoteTransportInput(mappedEvent);
}

function handleRemotePointerDown(event) {
  const viewerShell = event.target.closest("[data-remote-viewer-shell]");

  if (viewerShell) {
    viewerShell.focus();
  }

  const mappedEvent = mapRemotePointerEvent(event, "pointer_down");

  if (mappedEvent) {
    sendRemoteTransportInput(mappedEvent);
  }
}

function handleRemotePointerUp(event) {
  const mappedEvent = mapRemotePointerEvent(event, "pointer_up");

  if (mappedEvent) {
    sendRemoteTransportInput(mappedEvent);
  }
}

function handleRemoteWheel(event) {
  if (!shouldHandleRemoteInput(event, "scroll")) {
    return;
  }

  event.preventDefault();
  sendRemoteTransportInput({
    action: "scroll",
    x: null,
    y: null,
    deltaX: Math.round(event.deltaX || 0),
    deltaY: Math.round(event.deltaY || 0),
    key: null
  });
}

function handleRemoteKeyDown(event) {
  if (!shouldHandleRemoteInput(event, "key_down")) {
    return;
  }

  event.preventDefault();
  sendRemoteTransportInput({
    action: "key_down",
    x: null,
    y: null,
    deltaX: null,
    deltaY: null,
    key: normalizeRemoteKey(event.key)
  });
}

function handleRemoteKeyUp(event) {
  if (!shouldHandleRemoteInput(event, "key_up")) {
    return;
  }

  event.preventDefault();
  sendRemoteTransportInput({
    action: "key_up",
    x: null,
    y: null,
    deltaX: null,
    deltaY: null,
    key: normalizeRemoteKey(event.key)
  });
}

async function submitLivePrompt() {
  const selectedDeviceId = resolveLivePromptDeviceId({
    devices: state.syncSnapshot?.devices ?? [],
    selectedDeviceId: state.prompt.selectedDeviceId
  });
  const promptText = String(state.prompt.promptText || "").trim();

  if (!state.user?.uid || !selectedDeviceId) {
    state.prompt.submitError = "Choose a linked device before sending a prompt.";
    render();
    return;
  }

  if (!promptText) {
    state.prompt.submitError = "Write a short prompt before sending it.";
    render();
    return;
  }

  state.prompt.isSubmitting = true;
  state.prompt.submitError = null;
  render();

  try {
    const envelope = createEnvelope({
      kind: "prompt_request",
      accountId: state.user.uid,
      deviceId: selectedDeviceId,
      sessionId: null,
      messageId: createBrowserMessageId("browser-prompt"),
      createdAt: new Date().toISOString(),
      payload: {
        mode: state.prompt.promptMode,
        prompt: promptText,
        queueItemId: null
      }
    });
    const persisted = await queuePromptRequest({
      request: envelope,
      firestore: state.firestore
    });

    state.prompt.isSubmitting = false;
    state.prompt.hasCustomMode = false;
    state.prompt.lastQueueItemId = persisted.queueItemId;
    state.prompt.promptMode = state.account?.settings?.defaultPromptMode || "guided";
    state.prompt.promptText = "";
    render();
  } catch (error) {
    state.prompt.isSubmitting = false;
    state.prompt.submitError = simplifyPromptError(error);
    render();
  }
}

async function submitSettingsSave() {
  if (!state.user?.uid || !state.account) {
    state.settingsForm.saveError = "Sign in again before changing DeskPilot settings.";
    render();
    return;
  }

  const displayName = String(state.settingsForm.displayName || "").trim();
  const accountLabel = String(state.settingsForm.accountLabel || "").trim();

  if (!displayName) {
    state.settingsForm.saveError = "Add your name before saving the profile.";
    render();
    return;
  }

  if (!accountLabel) {
    state.settingsForm.saveError = "Add a workspace name before saving the settings.";
    render();
    return;
  }

  state.settingsForm.isSaving = true;
  state.settingsForm.saveError = null;
  state.settingsForm.saveSuccess = null;
  render();

  try {
    await Promise.all([
      writeFirestoreAccountProfile({
        accountId: state.user.uid,
        email: state.user.email || state.account.email || "",
        displayName,
        photoUrl: state.user.photoURL || "",
        accountLabel,
        plan: state.account.plan || "starter",
        createdAt: state.account.createdAt || null,
        firestore: state.firestore
      }),
      writeFirestoreAppSettings({
        accountId: state.user.uid,
        defaultPromptMode: state.settingsForm.defaultPromptMode,
        promptTone: state.settingsForm.promptTone,
        permissionsNoticeAccepted: state.settingsForm.permissionsNoticeAccepted,
        createdAt: state.account.settings?.createdAt || null,
        firestore: state.firestore
      })
    ]);

    if (state.auth?.currentUser && state.auth.currentUser.displayName !== displayName) {
      await updateProfile(state.auth.currentUser, {
        displayName
      });
    }

    state.settingsForm.isDirty = false;
    state.settingsForm.isSaving = false;
    state.settingsForm.saveSuccess = "Settings saved. DeskPilot will keep using these preferences.";
    render();
  } catch (error) {
    state.settingsForm.isSaving = false;
    state.settingsForm.saveError = simplifySettingsError(error);
    render();
  }
}

async function submitLiveUpload() {
  const selectedDeviceId = resolveLivePromptDeviceId({
    devices: state.syncSnapshot?.devices ?? [],
    selectedDeviceId: state.upload.selectedDeviceId
  });
  const pendingFile = state.upload.pendingFile;

  if (!state.user?.uid || !selectedDeviceId) {
    state.upload.uploadError = "Choose a linked device before uploading a file.";
    render();
    return;
  }

  if (!pendingFile) {
    state.upload.uploadError = "Choose a file before starting the upload.";
    render();
    return;
  }

  state.upload.isUploading = true;
  state.upload.uploadError = null;
  state.upload.lastUploadedName = null;
  render();

  try {
    const plannedUpload = createOwnerUploadPlan({
      accountId: state.user.uid,
      deviceId: selectedDeviceId,
      fileName: pendingFile.name,
      contentType: pendingFile.type || "application/octet-stream",
      sizeBytes: pendingFile.size
    });
    const storageRef = createStorageRef(state.storage, plannedUpload.path);

    await uploadBytes(storageRef, pendingFile, {
      contentType: plannedUpload.upload.contentType
    });

    const persistedUpload = {
      ...plannedUpload.upload,
      status: "available",
      updatedAt: new Date().toISOString()
    };

    await writeFirestoreUpload({
      accountId: state.user.uid,
      upload: persistedUpload,
      firestore: state.firestore
    });

    state.upload = {
      ...state.upload,
      isUploading: false,
      lastUploadedName: persistedUpload.displayName,
      pendingFile: null,
      pendingFileName: null,
      uploadError: null
    };
    render();
  } catch (error) {
    state.upload.isUploading = false;
    state.upload.uploadError = simplifyUploadError(error);
    render();
  }
}

async function openLiveUpload(uploadId) {
  if (!state.user?.uid || !state.storage) {
    state.upload.downloadError = "Sign in again before opening saved files from this browser.";
    render();
    return;
  }

  const upload = state.syncSnapshot?.uploads?.find((entry) => entry.uploadId === uploadId) || null;

  if (!upload) {
    state.upload.downloadError = "DeskPilot could not find that saved file anymore. Refresh the device list and try again.";
    render();
    return;
  }

  state.upload.activeDownloadId = upload.uploadId;
  state.upload.downloadError = null;
  state.upload.lastDownloadedName = null;
  render();

  try {
    const target = resolveOwnerDownloadTarget({
      accountId: state.user.uid,
      upload
    });
    const downloadUrl = await getDownloadURL(createStorageRef(state.storage, target.path));

    triggerBrowserDownload({
      downloadUrl,
      fileName: target.displayName
    });

    state.upload.activeDownloadId = null;
    state.upload.downloadError = null;
    state.upload.lastDownloadedName = target.displayName;
    render();
  } catch (error) {
    state.upload.activeDownloadId = null;
    state.upload.downloadError = simplifyDownloadError(error);
    render();
  }
}

async function startRemoteControlSession() {
  if (!state.user?.uid) {
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "error",
      errorMessage: null,
      isStartingSession: false,
      sessionId: null,
      startError: "Sign in again before opening remote control."
    };
    render();
    return;
  }

  const devices = state.syncSnapshot?.devices ?? [];
  const targetDevice = resolveRemoteControlStartDevice({
    devices,
    preferredDeviceId: state.remoteControl.requestedDeviceId || state.prompt.selectedDeviceId
  });

  if (!targetDevice) {
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "idle",
      errorMessage: null,
      isStartingSession: false,
      sessionId: null,
      startError: devices.length
        ? "Finish setup on a linked computer before starting remote control."
        : "Connect a computer to this account before starting remote control."
    };
    render();
    return;
  }

  const existingSession = (state.syncSnapshot?.sessions ?? []).find((session) =>
    session.deviceId === targetDevice.deviceId
    && ["pending", "ready", "active", "reconnecting"].includes(session.status)
  ) || null;

  if (existingSession) {
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "connecting",
      errorMessage: null,
      isStartingSession: false,
      requestedDeviceId: targetDevice.deviceId,
      requestedDeviceLabel: targetDevice.label || targetDevice.deviceId,
      sessionId: existingSession.sessionId,
      startError: null
    };
    render();
    return;
  }

  const sessionId = createBrowserMessageId("browser-remote-session");
  state.remoteControl = {
    ...state.remoteControl,
    connectionState: "connecting",
    errorMessage: null,
    isStartingSession: true,
    requestedDeviceId: targetDevice.deviceId,
    requestedDeviceLabel: targetDevice.label || targetDevice.deviceId,
    sessionId,
    startError: null
  };
  render();

  try {
    await requestRemoteControlSessionJoin({
      accountId: state.user.uid,
      deviceId: targetDevice.deviceId,
      origin: resolveSignalingOrigin(),
      sessionId
    });

    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "connecting",
      errorMessage: null,
      isStartingSession: false,
      requestedDeviceId: targetDevice.deviceId,
      requestedDeviceLabel: targetDevice.label || targetDevice.deviceId,
      sessionId,
      startError: null
    };
    render();
  } catch (error) {
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "error",
      errorMessage: null,
      isStartingSession: false,
      sessionId: null,
      startError: simplifyRemoteControlStartError(error)
    };
    render();
  }
}

async function runBusyAction(actionName, callback) {
  state.busyAction = actionName;
  state.errorMessage = null;
  render();

  try {
    await callback();
    state.busyAction = null;
    render();
  } catch (error) {
    state.busyAction = null;
    state.authState = "auth_error";
    state.errorMessage = simplifyAuthError(error);
    render();
  }
}

function render() {
  if (!root) {
    return;
  }

  const config = safeReadRuntimeConfig();
  root.innerHTML = renderBrowserRuntimeView({
    authState: state.authState,
    authFormState: state.authFlow,
    currentPath: state.route,
    account: state.account,
    promptState: state.prompt,
    remoteControlState: state.remoteControl,
    syncSnapshot: state.syncSnapshot,
    uploadState: state.upload,
    user: state.user,
    useEmulator: config?.useEmulator === true,
    errorMessage: state.errorMessage,
    busyAction: state.busyAction,
    settingsFormState: state.settingsForm
  });

  updateRemoteViewerDom();
  void syncRemoteControlTransport();
}

function safeReadRuntimeConfig() {
  return state.runtimeConfig;
}

function handlePopState() {
  state.route = globalThis.location?.pathname || "/";
  clearAuthFeedback();
  render();
}

function clearAccountSync() {
  if (!state.stopAccountSync) {
    return;
  }

  state.stopAccountSync();
  state.stopAccountSync = null;
}

async function syncRemoteControlTransport() {
  clearRemoteReconnectTimer();
  const session = pickRemoteControlSession(state.syncSnapshot, state.remoteControl.sessionId);
  const requestedTransport = preferredRemoteTransport();
  const waitingForSessionRecord =
    state.authState === "signed_in"
    && state.route === "/remote-control/"
    && Boolean(state.user?.uid)
    && !session
    && Boolean(
      state.remoteControl.isStartingSession
      || state.remoteControl.sessionId
      || state.remoteControl.startError
    );
  const shouldConnect =
    state.authState === "signed_in"
    && state.route === "/remote-control/"
    && Boolean(state.user?.uid)
    && Boolean(session?.sessionId)
    && ["pending", "ready", "active", "reconnecting"].includes(session.status);

  if (!shouldConnect) {
    if (waitingForSessionRecord) {
      disconnectRemoteControlTransport({
        preserveState: true
      });
      return;
    }

    disconnectRemoteControlTransport();
    return;
  }

  if (
    state.viewerSocket
    && state.remoteControl.sessionId === session.sessionId
    && [WebSocket.OPEN, WebSocket.CONNECTING, WebSocket.CLOSING].includes(state.viewerSocket.readyState)
  ) {
    return;
  }

  disconnectRemoteControlTransport();
  const origin = resolveSignalingOrigin();
  state.remoteControl = {
    ...state.remoteControl,
    connectionState: "connecting",
    activeTransport: "websocket",
    errorMessage: null,
    frameCount: 0,
    lastFrameAt: null,
    mediaState: requestedTransport === "webrtc" ? "connecting" : "fallback",
    isStartingSession: false,
    requestedTransport,
    requestedDeviceId: session.deviceId || state.remoteControl.requestedDeviceId,
    sessionId: session.sessionId,
    startError: null
  };

  const viewerSocket = new WebSocket(createTransportUrl({
    origin,
    accountId: state.user.uid,
    sessionId: session.sessionId,
    role: "viewer",
    authenticatedAccountId: state.user.uid,
    qualityMode: session.qualityLabel || state.remoteControl.qualityMode || "balanced",
    requestedTransport
  }));
  state.viewerSocket = viewerSocket;

  viewerSocket.addEventListener("message", handleRemoteTransportMessage);
  viewerSocket.addEventListener("close", handleRemoteTransportClose);
  viewerSocket.addEventListener("error", handleRemoteTransportError);
  viewerSocket.addEventListener("open", handleRemoteTransportOpen);
}

function disconnectRemoteControlTransport({
  preserveState = false
} = {}) {
  const preservedState = preserveState
    ? {
        ...state.remoteControl,
        activeTransport: "websocket",
        frameContentType: null,
        frameCount: 0,
        frameDataBase64: null,
        inputMessage: null,
        inputTransport: "websocket",
        lastFrameAt: null,
        mediaState: state.remoteControl.isStartingSession || state.remoteControl.sessionId ? "connecting" : "idle",
        videoReady: false,
        viewerMetrics: {
          ...state.remoteControl.viewerMetrics,
          frameDelayMs: null
        }
      }
    : null;

  clearRemoteReconnectTimer();
  clearRemoteTransportPingLoop();

  if (state.viewerSocket) {
    state.viewerSocket.removeEventListener("message", handleRemoteTransportMessage);
    state.viewerSocket.removeEventListener("close", handleRemoteTransportClose);
    state.viewerSocket.removeEventListener("error", handleRemoteTransportError);
    state.viewerSocket.removeEventListener("open", handleRemoteTransportOpen);
    state.viewerSocket.close();
    state.viewerSocket = null;
  }

  teardownRemotePeerConnection();
  state.viewerPendingIceCandidates = [];
  state.remoteControl = preserveState
    ? preservedState
    : createInitialRemoteControlState({
        qualityMode: state.remoteControl.qualityMode
      });
  updateRemoteViewerDom();
}

function handleRemoteTransportOpen() {
  sendRemoteTransportMessage({
    type: "transport_ping",
    body: {
      sessionId: state.remoteControl.sessionId,
      sentAtMs: Date.now()
    }
  }, {
    preferControlChannel: false
  });
  scheduleRemoteTransportPingLoop();

  if (state.remoteControl.requestedTransport === "webrtc") {
    ensureRemotePeerConnection();
  }
}

function handleRemoteTransportMessage(event) {
  const message = parseTransportMessage(event.data);

  if (message.type === "transport_ready" || message.type === "transport_status") {
    const activeTransport = normalizeTransportProtocol(message.body?.activeTransport || state.remoteControl.activeTransport);
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: message.body?.hostConnected === false ? "reconnecting" : "live",
      activeTransport,
      errorMessage: null,
      inputMessage: null,
      isStartingSession: false,
      lastFrameAt: message.body?.lastFrameAt || state.remoteControl.lastFrameAt,
      mediaState: activeTransport === "webrtc"
        ? (state.remoteControl.videoReady ? "connected" : state.remoteControl.mediaState)
        : state.remoteControl.mediaState === "connected"
          ? "fallback"
          : state.remoteControl.mediaState,
      qualityMode: message.body?.qualityMode || state.remoteControl.qualityMode,
      requestedTransport: normalizeTransportProtocol(message.body?.requestedTransport || state.remoteControl.requestedTransport),
      requestedDeviceId: message.body?.deviceId || state.remoteControl.requestedDeviceId,
      transportProfile: message.body?.transportProfile || state.remoteControl.transportProfile,
      transportMetrics: message.body?.transportMetrics || state.remoteControl.transportMetrics,
      sessionId: message.body?.sessionId || state.remoteControl.sessionId,
      startError: null
    };
    render();
    return;
  }

  if (message.type === "transport_signal") {
    void handleRemoteWebRtcSignal(message.body);
    return;
  }

  if (message.type === "transport_media_state") {
    state.remoteControl = {
      ...state.remoteControl,
      activeTransport: normalizeTransportProtocol(message.body?.transportProtocol || state.remoteControl.activeTransport),
      mediaState: message.body?.mediaState || state.remoteControl.mediaState,
      transportMetrics: message.body?.transportMetrics || state.remoteControl.transportMetrics
    };
    render();
    return;
  }

  if (message.type === "transport_frame") {
    const frameDelayMs = measureFrameDelayMs(message.body?.capturedAt);
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "live",
      activeTransport: "websocket",
      frameCount: state.remoteControl.frameCount + 1,
      frameContentType: message.body?.contentType || "image/jpeg",
      frameDataBase64: message.body?.dataBase64 || null,
      inputMessage: state.remoteControl.inputMessage,
      lastFrameAt: message.body?.capturedAt || state.remoteControl.lastFrameAt,
      mediaState: "fallback",
      viewerMetrics: {
        ...state.remoteControl.viewerMetrics,
        frameDelayMs
      },
      videoReady: false
    };
    updateRemoteViewerDom();
    return;
  }

  if (message.type === "transport_pong") {
    const socketRttMs = measureSocketRttMs(message.body?.sentAtMs);
    state.remoteControl = {
      ...state.remoteControl,
      viewerMetrics: {
        ...state.remoteControl.viewerMetrics,
        socketRttMs
      }
    };
    return;
  }

  if (message.type === "transport_error") {
    state.remoteControl = {
      ...state.remoteControl,
      connectionState: "error",
      errorMessage: typeof message.body?.message === "string"
        ? message.body.message
        : "DeskPilot could not keep the live viewer open."
    };
    render();
  }
}

function handleRemoteTransportClose() {
  state.viewerSocket = null;
  clearRemoteTransportPingLoop();
  teardownRemotePeerConnection();

  if (state.route !== "/remote-control/") {
    return;
  }

  state.remoteControl = {
    ...state.remoteControl,
    connectionState: "reconnecting"
  };
  render();
  scheduleRemoteControlReconnect();
}

function handleRemoteTransportError() {
  clearRemoteTransportPingLoop();
  state.remoteControl = {
    ...state.remoteControl,
    connectionState: "error",
    errorMessage: "DeskPilot could not keep the live viewer connected."
  };
  render();

  if (!state.viewerSocket || state.viewerSocket.readyState === WebSocket.CLOSED) {
    scheduleRemoteControlReconnect();
  }
}

function updateRemoteViewerDom() {
  if (!root) {
    return;
  }

  const videoElement = root.querySelector("[data-remote-video]");
  const frameElement = root.querySelector("[data-remote-frame]");
  const placeholderElement = root.querySelector("[data-remote-placeholder]");
  const metaElement = root.querySelector("[data-remote-frame-meta]");

  if (!frameElement || !placeholderElement || !metaElement) {
    return;
  }

  const inputMetaElement = root.querySelector("[data-remote-input-meta]");
  const shouldShowVideo = Boolean(videoElement && state.viewerRemoteStream && state.remoteControl.videoReady);

  if (videoElement) {
    if (shouldShowVideo) {
      if (videoElement.srcObject !== state.viewerRemoteStream) {
        videoElement.srcObject = state.viewerRemoteStream;
      }
      videoElement.style.display = "block";
      void videoElement.play?.().catch(() => {});
    } else {
      if (videoElement.srcObject) {
        videoElement.srcObject = null;
      }
      videoElement.style.display = "none";
    }
  }

  if (!shouldShowVideo && state.remoteControl.frameDataBase64) {
    frameElement.src = `data:${state.remoteControl.frameContentType || "image/jpeg"};base64,${state.remoteControl.frameDataBase64}`;
    frameElement.style.display = "block";
    placeholderElement.style.display = "none";
  } else {
    frameElement.removeAttribute("src");
    frameElement.style.display = "none";
    placeholderElement.style.display = shouldShowVideo ? "none" : "block";
  }

  metaElement.textContent = [
    shouldShowVideo
      ? "WebRTC live video"
      : state.remoteControl.frameCount > 0
      ? `${state.remoteControl.frameCount} live frame${state.remoteControl.frameCount === 1 ? "" : "s"}`
      : "No live frames yet",
    state.remoteControl.activeTransport === "webrtc" ? "Low-latency transport" : "WebSocket fallback",
    state.remoteControl.lastFrameAt ? `Last frame ${state.remoteControl.lastFrameAt}` : null,
    state.remoteControl.transportProfile?.targetFps ? `${state.remoteControl.transportProfile.targetFps} fps target` : null
  ]
    .filter(Boolean)
    .join(" • ");

  if (inputMetaElement) {
    inputMetaElement.textContent = state.remoteControl.inputMessage
      || (state.remoteControl.connectionState === "reconnecting"
        ? "Control is paused while the live session reconnects."
        : "Tap or click the live view to keep keyboard control on this screen.");
  }
}

function resolveSignalingOrigin() {
  return state.runtimeConfig?.signalingOrigin
    || globalThis.location?.origin
    || "http://127.0.0.1:8080";
}

function preferredRemoteTransport() {
  return canUseBrowserWebRtc()
    ? "webrtc"
    : "websocket";
}

function canUseBrowserWebRtc() {
  return typeof globalThis.RTCPeerConnection === "function";
}

function ensureRemotePeerConnection() {
  if (!canUseBrowserWebRtc()) {
    return state.viewerPeerConnection;
  }

  if (state.viewerPeerConnection && shouldRecycleRemotePeerConnectionState(state.viewerPeerConnection.connectionState)) {
    teardownRemotePeerConnection();
  }

  if (state.viewerPeerConnection) {
    return state.viewerPeerConnection;
  }

  const peerConnection = new globalThis.RTCPeerConnection({
    iceServers: resolveTransportIceServers({
      rawIceServers: state.runtimeConfig?.iceServers
    })
  });
  state.viewerPeerConnection = peerConnection;
  state.remoteControl = {
    ...state.remoteControl,
    requestedTransport: "webrtc"
  };

  peerConnection.onicecandidate = ({ candidate }) => {
    if (!candidate) {
      return;
    }

    sendRemoteTransportMessage({
      type: "transport_signal",
      body: {
        sessionId: state.remoteControl.sessionId,
        signalType: "ice_candidate",
        candidate: candidate.toJSON ? candidate.toJSON() : candidate
      }
    }, {
      preferControlChannel: false
    });
  };
  peerConnection.onconnectionstatechange = () => {
    handleRemotePeerConnectionStateChange(peerConnection.connectionState || "new");
  };
  peerConnection.ontrack = (remoteTrackEvent) => {
    const [stream = new globalThis.MediaStream([remoteTrackEvent.track])] = remoteTrackEvent.streams || [];
    state.viewerRemoteStream = stream;
    state.remoteControl = {
      ...state.remoteControl,
      activeTransport: "webrtc",
      connectionState: "live",
      mediaState: "connected",
      videoReady: true
    };
    render();
  };
  peerConnection.ondatachannel = ({ channel }) => {
    bindRemoteControlChannel(channel);
  };

  return peerConnection;
}

async function handleRemoteWebRtcSignal(body = {}) {
  const peerConnection = ensureRemotePeerConnection();

  if (!peerConnection) {
    return;
  }

  if (body.signalType === "offer" && body.description) {
    await peerConnection.setRemoteDescription(resolveBrowserSessionDescription(body.description));
    await flushRemoteIceCandidates();
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    sendRemoteTransportMessage({
      type: "transport_signal",
      body: {
        sessionId: state.remoteControl.sessionId,
        signalType: "answer",
        description: serializeBrowserSessionDescription(peerConnection.localDescription || answer)
      }
    }, {
      preferControlChannel: false
    });
    return;
  }

  if (body.signalType === "ice_candidate" && body.candidate) {
    if (!peerConnection.remoteDescription?.type) {
      state.viewerPendingIceCandidates.push(body.candidate);
      return;
    }

    try {
      await peerConnection.addIceCandidate(resolveBrowserIceCandidate(body.candidate));
    } catch (error) {
      state.remoteControl = {
        ...state.remoteControl,
        errorMessage: "DeskPilot could not attach one part of the live video path."
      };
      render();
    }
  }
}

function handleRemotePeerConnectionStateChange(connectionState) {
  if (connectionState === "connected") {
    state.remoteControl = {
      ...state.remoteControl,
      activeTransport: "webrtc",
      connectionState: "live",
      mediaState: "connected"
    };
    render();
    return;
  }

  if (["failed", "disconnected", "closed"].includes(connectionState)) {
    const nextConnectionState = state.viewerSocket?.readyState === WebSocket.OPEN
      ? "live"
      : "reconnecting";
    state.viewerRemoteStream = null;
    state.remoteControl = {
      ...state.remoteControl,
      activeTransport: "websocket",
      connectionState: nextConnectionState,
      mediaState: connectionState === "closed" ? "fallback" : "reconnecting",
      videoReady: false
    };
    render();
  }
}

function bindRemoteControlChannel(channel) {
  if (state.viewerControlChannel && state.viewerControlChannel !== channel) {
    try {
      state.viewerControlChannel.close();
    } catch {}
  }

  state.viewerControlChannel = channel;
  channel.onopen = () => {
    state.remoteControl = {
      ...state.remoteControl,
      inputTransport: "webrtc"
    };
    updateRemoteViewerDom();
  };
  channel.onclose = () => {
    if (state.viewerControlChannel === channel) {
      state.viewerControlChannel = null;
    }
    state.remoteControl = {
      ...state.remoteControl,
      inputTransport: "websocket"
    };
    updateRemoteViewerDom();
  };
  channel.onmessage = ({ data }) => {
    try {
      const message = parseTransportMessage(data);

      if (message.type === "transport_quality" && message.body?.qualityMode) {
        state.remoteControl = {
          ...state.remoteControl,
          qualityMode: message.body.qualityMode
        };
        render();
      }
    } catch {}
  };
}

function teardownRemotePeerConnection() {
  if (state.viewerControlChannel) {
    try {
      state.viewerControlChannel.close();
    } catch {}
    state.viewerControlChannel = null;
  }

  if (state.viewerPeerConnection) {
    try {
      state.viewerPeerConnection.close();
    } catch {}
    state.viewerPeerConnection = null;
  }

  state.viewerPendingIceCandidates = [];
  state.viewerRemoteStream = null;
}

export function shouldRecycleRemotePeerConnectionState(connectionState) {
  return ["failed", "disconnected", "closed"].includes(connectionState);
}

export {
  getDeviceActivityTimestamp,
  isLikelyStaleBrowserDevice,
  resolveRemoteControlStartDevice
};

function serializeBrowserSessionDescription(description) {
  return {
    type: description.type,
    sdp: description.sdp
  };
}

function resolveBrowserSessionDescription(description) {
  if (typeof globalThis.RTCSessionDescription === "function") {
    return new globalThis.RTCSessionDescription(description);
  }

  return description;
}

function resolveBrowserIceCandidate(candidate) {
  if (typeof globalThis.RTCIceCandidate === "function") {
    return new globalThis.RTCIceCandidate(candidate);
  }

  return candidate;
}

async function flushRemoteIceCandidates() {
  if (!state.viewerPeerConnection || !state.viewerPendingIceCandidates.length) {
    return;
  }

  const pendingCandidates = [...state.viewerPendingIceCandidates];
  state.viewerPendingIceCandidates = [];

  for (const candidate of pendingCandidates) {
    try {
      await state.viewerPeerConnection.addIceCandidate(resolveBrowserIceCandidate(candidate));
    } catch (error) {
      state.remoteControl = {
        ...state.remoteControl,
        errorMessage: "DeskPilot could not attach one part of the live video path."
      };
      render();
      break;
    }
  }
}

function fallbackAccountFromSnapshot({ user, snapshot }) {
  return {
    label: user.displayName || user.email || "DeskPilot account",
    deviceCount: snapshot.devices.length,
    activeSessionCount: snapshot.sessions.filter((session) =>
      ["pending", "ready", "active", "reconnecting"].includes(session.status)
    ).length,
    queueDepth: snapshot.queueItems.filter((item) =>
      ["queued", "claimed", "in_progress", "waiting_on_owner"].includes(item.status)
    ).length
  };
}

function shouldHandleBrowserNavigation(link) {
  const href = link.getAttribute("href");
  return typeof href === "string" && href.startsWith("/");
}

function navigateToRoute(nextPath, {
  replace = false
} = {}) {
  if (!nextPath || nextPath === state.route) {
    return;
  }

  if (replace) {
    globalThis.history?.replaceState({}, "", nextPath);
  } else {
    globalThis.history?.pushState({}, "", nextPath);
  }

  state.route = globalThis.location?.pathname || nextPath;
}

function ensureAuthRouteForSignedOutState() {
  if (["/", "/login/", "/signup/", "/forgot-password/"].includes(normalizeRoute(state.route))) {
    return;
  }

  navigateToRoute("/", {
    replace: true
  });
}

function ensureHomeRouteForSignedInState() {
  const normalized = normalizeRoute(state.route);

  if (!["/login/", "/signup/", "/forgot-password/"].includes(normalized)) {
    return;
  }

  navigateToRoute("/", {
    replace: true
  });
}

function shouldShowSignedInShell(snapshot) {
  return Boolean(
    snapshot?.lastSyncedAt
    || snapshot?.account
    || snapshot?.devices?.length
    || snapshot?.queueItems?.length
    || snapshot?.sessions?.length
    || snapshot?.uploads?.length
    || (snapshot?.syncStatus?.kind && snapshot.syncStatus.kind !== "info")
  );
}

function normalizeRoute(pathname) {
  if (!pathname) {
    return "/";
  }

  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

function clearAuthFeedback() {
  state.errorMessage = null;
  state.authFlow.successMessage = null;
}

function validateAuthForm(mode) {
  const email = String(state.authFlow.email || "").trim();
  const password = String(state.authFlow.password || "");
  const confirmPassword = String(state.authFlow.confirmPassword || "");
  const displayName = String(state.authFlow.displayName || "").trim();

  if (!email) {
    state.authState = "signed_out";
    state.errorMessage = "Enter your email so DeskPilot knows which account to use.";
    render();
    return null;
  }

  if (!looksLikeEmail(email)) {
    state.authState = "signed_out";
    state.errorMessage = "Use a valid email address so DeskPilot can finish the account step.";
    render();
    return null;
  }

  if (mode === "forgot") {
    return {
      email
    };
  }

  if (!password) {
    state.authState = "signed_out";
    state.errorMessage = mode === "signup"
      ? "Choose a password before creating the account."
      : "Enter your password to log in.";
    render();
    return null;
  }

  if (password.length < 6) {
    state.authState = "signed_out";
    state.errorMessage = "Use a password with at least 6 characters.";
    render();
    return null;
  }

  if (mode === "signup") {
    if (!displayName) {
      state.authState = "signed_out";
      state.errorMessage = "Add a short name so DeskPilot can personalise your workspace.";
      render();
      return null;
    }

    if (confirmPassword !== password) {
      state.authState = "signed_out";
      state.errorMessage = "Make sure both password fields match before creating the account.";
      render();
      return null;
    }
  }

  return {
    displayName,
    email,
    password
  };
}

function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function resolveLivePromptDeviceId({ devices, selectedDeviceId }) {
  if (selectedDeviceId && devices.some((device) => device.deviceId === selectedDeviceId)) {
    return selectedDeviceId;
  }

  return devices[0]?.deviceId || null;
}

function resolveRemoteControlStartDevice({
  devices,
  preferredDeviceId
}) {
  const readyDevices = sortDevicesForActiveUse(
    devices.filter((device) => isDeviceReadyForRemoteControl(device))
  );

  if (preferredDeviceId) {
    const preferredDevice = readyDevices.find((device) => device.deviceId === preferredDeviceId) || null;

    if (preferredDevice) {
      return preferredDevice;
    }
  }

  return readyDevices[0] || null;
}

function isDeviceReadyForRemoteControl(device) {
  return Boolean(
    device
    && ["online", "ready", "active", "reconnecting"].includes(device.status)
    && !isLikelyStaleBrowserDevice(device)
  );
}

function sortDevicesForActiveUse(devices) {
  return [...devices].sort((left, right) =>
    getDeviceActivityTimestamp(right).localeCompare(getDeviceActivityTimestamp(left))
  );
}

function isLikelyStaleBrowserDevice(device, now = Date.now(), staleAfterMs = 2 * 60 * 1000) {
  const lastHeartbeatAt = Date.parse(device?.lastHeartbeatAt || "");

  if (!Number.isFinite(lastHeartbeatAt)) {
    return false;
  }

  return now - lastHeartbeatAt >= staleAfterMs;
}

function getDeviceActivityTimestamp(device) {
  return String(device?.lastHeartbeatAt || device?.updatedAt || device?.createdAt || "");
}

function createBrowserMessageId(prefix) {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}`;
}

function createInitialPromptState() {
  return {
    hasCustomMode: false,
    isSubmitting: false,
    lastQueueItemId: null,
    promptMode: "guided",
    promptText: "",
    selectedDeviceId: null,
    submitError: null
  };
}

function createInitialAuthFormState() {
  return {
    confirmPassword: "",
    displayName: "",
    email: "",
    password: "",
    successMessage: null
  };
}

function createInitialSettingsFormState() {
  return {
    accountLabel: "",
    defaultPromptMode: "guided",
    displayName: "",
    isDirty: false,
    isSaving: false,
    permissionsNoticeAccepted: true,
    promptTone: "plain_english",
    saveError: null,
    saveSuccess: null
  };
}

function syncSettingsFormWithAccount(account) {
  if (!account || state.settingsForm.isDirty || state.settingsForm.isSaving) {
    return;
  }

  state.settingsForm = {
    ...state.settingsForm,
    accountLabel: account.label || "",
    defaultPromptMode: account.settings?.defaultPromptMode || "guided",
    displayName: account.displayName || account.label || "",
    permissionsNoticeAccepted: account.settings?.permissionsNoticeAccepted !== false,
    promptTone: account.settings?.promptTone || "plain_english",
    saveError: null,
    saveSuccess: null
  };
}

function applyAccountDefaultsToPrompt(account) {
  if (!account?.settings?.defaultPromptMode || state.prompt.hasCustomMode) {
    return;
  }

  state.prompt.promptMode = account.settings.defaultPromptMode;
}

function markSettingsDirty() {
  state.settingsForm.isDirty = true;
  state.settingsForm.saveError = null;
  state.settingsForm.saveSuccess = null;
}

function createInitialUploadState() {
  return {
    activeDownloadId: null,
    downloadError: null,
    isUploading: false,
    lastDownloadedName: null,
    lastUploadedName: null,
    pendingFile: null,
    pendingFileName: null,
    selectedDeviceId: null,
    uploadError: null
  };
}

export function createInitialRemoteControlState({
  qualityMode = "balanced"
} = {}) {
  return {
    activeTransport: "websocket",
    connectionState: "idle",
    errorMessage: null,
    frameContentType: null,
    frameCount: 0,
    frameDataBase64: null,
    inputMessage: null,
    inputTransport: "websocket",
    isStartingSession: false,
    lastPointerMoveAt: 0,
    lastFrameAt: null,
    mediaState: "idle",
    qualityMode,
    requestedTransport: preferredRemoteTransport(),
    requestedDeviceId: null,
    requestedDeviceLabel: null,
    sessionId: null,
    startError: null,
    transportMetrics: null,
    transportProfile: null,
    viewerMetrics: {
      frameDelayMs: null,
      socketRttMs: null
    },
    videoReady: false
  };
}

function scheduleRemoteControlReconnect() {
  if (state.remoteReconnectTimer || state.route !== "/remote-control/") {
    return;
  }

  state.remoteReconnectTimer = globalThis.setTimeout(() => {
    state.remoteReconnectTimer = null;
    void syncRemoteControlTransport();
  }, 450);
}

function clearRemoteReconnectTimer() {
  if (!state.remoteReconnectTimer) {
    return;
  }

  globalThis.clearTimeout(state.remoteReconnectTimer);
  state.remoteReconnectTimer = null;
}

function scheduleRemoteTransportPingLoop() {
  clearRemoteTransportPingLoop();

  const tick = () => {
    if (!isViewerSocketOpen()) {
      return;
    }

    sendRemoteTransportMessage({
      type: "transport_ping",
      body: {
        sessionId: state.remoteControl.sessionId,
        sentAtMs: Date.now()
      }
    }, {
      preferControlChannel: false
    });
    state.remotePingTimer = globalThis.setTimeout(tick, 1500);
  };

  state.remotePingTimer = globalThis.setTimeout(tick, 1500);
}

function clearRemoteTransportPingLoop() {
  if (!state.remotePingTimer) {
    return;
  }

  globalThis.clearTimeout(state.remotePingTimer);
  state.remotePingTimer = null;
}

function shouldSendPointerMove(event) {
  if (!shouldHandleRemoteInput(event, "pointer_move")) {
    return false;
  }

  return Date.now() - (state.remoteControl.lastPointerMoveAt || 0) >= 16;
}

function mapRemotePointerEvent(event, action) {
  if (!shouldHandleRemoteInput(event, action)) {
    return null;
  }

  const frameElement = root?.querySelector("[data-remote-video]") || root?.querySelector("[data-remote-frame]");

  if (!frameElement || !frameElement.getBoundingClientRect) {
    return null;
  }

  const rect = frameElement.getBoundingClientRect();

  if (!rect.width || !rect.height) {
    return null;
  }

  const naturalWidth = frameElement.videoWidth || frameElement.naturalWidth || rect.width;
  const naturalHeight = frameElement.videoHeight || frameElement.naturalHeight || rect.height;
  const x = Math.max(0, Math.min(naturalWidth, Math.round(((event.clientX - rect.left) / rect.width) * naturalWidth)));
  const y = Math.max(0, Math.min(naturalHeight, Math.round(((event.clientY - rect.top) / rect.height) * naturalHeight)));

  return {
    action,
    x,
    y,
    deltaX: null,
    deltaY: null,
    key: null
  };
}

function shouldHandleRemoteInput(event, action) {
  if (state.route !== "/remote-control/" || !hasRemoteTransportPath()) {
    return false;
  }

  const session = pickRemoteControlSession(state.syncSnapshot, state.remoteControl.sessionId);

  if (!session || session.sessionId !== state.remoteControl.sessionId) {
    return false;
  }

  if (session.status === "reconnecting" || state.remoteControl.connectionState === "reconnecting") {
    setRemoteInputMessage("Control is paused while the live session reconnects.");
    return false;
  }

  if (session.controlState === "permission_blocked") {
    setRemoteInputMessage("This host still needs input permission before live control can continue.");
    return false;
  }

  if (session.controlState === "view_only") {
    setRemoteInputMessage("This host is sharing the screen, but control is staying view only.");
    return false;
  }

  if ((action === "pointer_move" || action === "pointer_down" || action === "pointer_up" || action === "scroll") && session.controlState !== "control_ready") {
    setRemoteInputMessage("Pointer control is still limited on this host.");
    return false;
  }

  if ((action === "key_down" || action === "key_up") && !["control_ready", "keyboard_only"].includes(session.controlState)) {
    setRemoteInputMessage("Keyboard control is not ready on this host yet.");
    return false;
  }

  const viewerShell = root?.querySelector("[data-remote-viewer-shell]");

  if ((action === "key_down" || action === "key_up") && viewerShell && globalThis.document?.activeElement !== viewerShell) {
    return false;
  }

  if (event.target && !event.target.closest?.("[data-remote-viewer-shell]") && action !== "key_down" && action !== "key_up") {
    return false;
  }

  return true;
}

function sendRemoteTransportInput(inputEvent) {
  if (!hasRemoteTransportPath()) {
    return;
  }

  setRemoteInputMessage(null);
  sendRemoteTransportMessage({
    type: "transport_input",
    body: {
      sessionId: state.remoteControl.sessionId,
      event: {
        ...inputEvent,
        sentAtMs: Date.now()
      }
    }
  });
}

function setRemoteInputMessage(message) {
  if (state.remoteControl.inputMessage === message) {
    return;
  }

  state.remoteControl = {
    ...state.remoteControl,
    inputMessage: message
  };
  updateRemoteViewerDom();
}

function hasRemoteTransportPath() {
  return isControlChannelOpen() || isViewerSocketOpen();
}

function isViewerSocketOpen() {
  return Boolean(state.viewerSocket && state.viewerSocket.readyState === WebSocket.OPEN);
}

function isControlChannelOpen() {
  return Boolean(state.viewerControlChannel && state.viewerControlChannel.readyState === "open");
}

function sendRemoteTransportMessage(message, {
  preferControlChannel = true
} = {}) {
  const encodedMessage = JSON.stringify(createTransportMessage(message));

  if (preferControlChannel && isControlChannelOpen()) {
    state.viewerControlChannel.send(encodedMessage);
    return true;
  }

  if (isViewerSocketOpen()) {
    state.viewerSocket.send(encodedMessage);
    return true;
  }

  return false;
}

function normalizeRemoteKey(key) {
  return typeof key === "string" && key.length
    ? key.slice(0, 32)
    : "Unknown";
}

export function measureFrameDelayMs(capturedAt) {
  const frameTimestamp = typeof capturedAt === "string"
    ? new Date(capturedAt).getTime()
    : Number.NaN;

  if (!Number.isFinite(frameTimestamp)) {
    return null;
  }

  return Math.max(0, Date.now() - frameTimestamp);
}

export function measureSocketRttMs(sentAtMs) {
  return typeof sentAtMs === "number" && Number.isFinite(sentAtMs)
    ? Math.max(0, Date.now() - sentAtMs)
    : null;
}

async function requestRemoteControlSessionJoin({
  accountId,
  deviceId,
  origin,
  sessionId
}) {
  const response = await fetch(`${origin}/sessions/join`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accountId}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      accountId,
      deviceId,
      mode: "remote_control",
      sessionId
    })
  });

  let payload = null;

  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok || payload?.ok === false) {
    throw new Error(
      payload?.result?.message
      || "DeskPilot could not start remote control yet."
    );
  }

  return payload;
}

function simplifyRemoteControlStartError(error) {
  const message = typeof error?.message === "string"
    ? error.message.toLowerCase()
    : "";

  if (message.includes("sign-in is required")) {
    return "Sign in again before starting remote control.";
  }

  if (message.includes("different account")) {
    return "This computer belongs to a different account. Sign in with the same account on both sides.";
  }

  if (message.includes("could not fetch") || message.includes("failed to fetch")) {
    return "DeskPilot could not reach the live session service. Keep the local stack running, then try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not start remote control yet. Try again in a moment.";
}

function triggerBrowserDownload({ downloadUrl, fileName }) {
  if (!globalThis.document?.createElement) {
    throw new Error("DeskPilot could not open this saved file because the browser download helper is unavailable.");
  }

  const anchor = globalThis.document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = fileName || "";
  anchor.rel = "noopener";
  anchor.target = "_blank";
  anchor.style.display = "none";
  globalThis.document.body?.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function simplifyPromptError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (message.includes("permission")) {
    return "DeskPilot could not save the prompt because this browser account does not have access yet.";
  }

  if (message.includes("network") || message.includes("offline")) {
    return "DeskPilot could not reach the prompt queue right now. Keep this browser online and try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not save this prompt right now.";
}

function simplifyUploadError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (message.includes("permission")) {
    return "DeskPilot could not upload this file because the browser account does not have Storage access yet.";
  }

  if (message.includes("storage")) {
    return "DeskPilot could not finish the Storage upload. Check the Firebase bucket setup and try again.";
  }

  if (message.includes("network") || message.includes("offline")) {
    return "DeskPilot lost the connection during the upload. Keep this browser online and try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not upload this file right now.";
}

function simplifyDownloadError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (message.includes("different account") || message.includes("outside the signed-in account")) {
    return "DeskPilot blocked this file because it is not inside the signed-in owner path.";
  }

  if (message.includes("permission")) {
    return "DeskPilot could not open this file because the browser account does not have access yet.";
  }

  if (message.includes("object-not-found") || message.includes("no object")) {
    return "DeskPilot could not find this saved file anymore. Try refreshing the device page.";
  }

  if (message.includes("network") || message.includes("offline")) {
    return "DeskPilot lost the connection while opening this file. Keep the browser online and try again.";
  }

  if (message.includes("available")) {
    return "DeskPilot can open this file after the upload finishes. Wait for the saved file status, then try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not open this saved file right now.";
}

function simplifyAuthError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (
    message.includes("invalid-credential")
    || message.includes("wrong-password")
    || message.includes("user-not-found")
    || message.includes("invalid-login-credentials")
    || message.includes("email_not_found")
    || message.includes("email-not-found")
  ) {
    return state.runtimeConfig?.useEmulator
      ? "That email and password do not match a local DeskPilot test account yet. Use Create account instead if this is your first time here."
      : "That email and password do not match a DeskPilot account yet.";
  }

  if (message.includes("email-already-in-use")) {
    return "That email already has a DeskPilot account. Try logging in instead.";
  }

  if (message.includes("weak-password")) {
    return "Choose a slightly stronger password, then try again.";
  }

  if (message.includes("too-many-requests")) {
    return "DeskPilot paused sign-in for a moment after too many tries. Wait a bit, then try again.";
  }

  if (message.includes("popup")) {
    return "The sign-in popup did not finish. Open it again and complete the account step.";
  }

  if (message.includes("network") || message.includes("offline")) {
    return "DeskPilot could not reach Firebase sign-in right now. Check the connection and try again.";
  }

  if (message.includes("auth")) {
    return "DeskPilot could not finish the browser sign-in step yet. Check the Firebase auth setup and try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not finish the browser sign-in step yet.";
}

function simplifySettingsError(error) {
  const message = `${error?.code || ""} ${error?.message || error || ""}`.toLowerCase();

  if (message.includes("permission")) {
    return "DeskPilot could not save those settings because this account does not have access yet.";
  }

  if (message.includes("network") || message.includes("offline")) {
    return "DeskPilot could not reach settings right now. Keep this browser online and try again.";
  }

  return typeof error?.message === "string" && error.message.trim()
    ? error.message
    : "DeskPilot could not save those settings right now.";
}
