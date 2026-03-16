import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';
import 'package:local_auth/local_auth.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:speech_to_text/speech_to_text.dart';
import 'package:uuid/uuid.dart';

const _prefsInstallationId = 'deskpilot_installation_id';
const _prefsSelectedDesktopId = 'deskpilot_selected_desktop_id';
const _prefsSelectedAgentRuntimeId = 'deskpilot_selected_agent_runtime_id';
const _prefsNotificationsEnabled = 'deskpilot_notifications_enabled';
const _prefsBiometricLockEnabled = 'deskpilot_biometric_lock_enabled';

bool get _isDesktopController =>
    Platform.isMacOS || Platform.isWindows || Platform.isLinux;

bool get _supportsPushNotifications => Platform.isAndroid || Platform.isIOS;

bool get _supportsQrPairScanner => Platform.isAndroid || Platform.isIOS;

String _platformDisplayName() {
  if (Platform.isAndroid) {
    return 'Android';
  }
  if (Platform.isIOS) {
    return 'iOS';
  }
  if (Platform.isMacOS) {
    return 'macOS';
  }
  if (Platform.isWindows) {
    return 'Windows';
  }
  if (Platform.isLinux) {
    return 'Linux';
  }
  return Platform.operatingSystem;
}

String _controllerConsoleLabel() {
  return _isDesktopController ? 'desktop console' : 'mobile console';
}

String _controllerInstallationName() {
  final suffix = _isDesktopController ? 'desktop' : 'mobile';
  return '${_platformDisplayName()} $suffix';
}

class _PromptMediaAttachment {
  const _PromptMediaAttachment({
    required this.id,
    required this.name,
    required this.kind,
    required this.contentType,
    required this.downloadUrl,
    required this.storagePath,
    required this.sizeBytes,
  });

  final String id;
  final String name;
  final String kind;
  final String contentType;
  final String downloadUrl;
  final String storagePath;
  final int sizeBytes;

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'name': name,
      'kind': kind,
      'contentType': contentType,
      'downloadUrl': downloadUrl,
      'storagePath': storagePath,
      'sizeBytes': sizeBytes,
    };
  }
}

List<Map<String, dynamic>> _normalizedMediaAttachments(dynamic raw) {
  return (raw as List<dynamic>? ?? const <dynamic>[])
      .whereType<Map>()
      .map((entry) => entry.cast<String, dynamic>())
      .toList();
}

bool _attachmentIsImage(Map<String, dynamic> attachment) {
  final kind = attachment['kind']?.toString().toLowerCase() ?? '';
  final contentType =
      attachment['contentType']?.toString().toLowerCase().trim() ?? '';
  return kind == 'image' || contentType.startsWith('image/');
}

String _formatAttachmentSize(int bytes) {
  if (bytes <= 0) {
    return '';
  }
  if (bytes < 1024) {
    return '$bytes B';
  }
  if (bytes < 1024 * 1024) {
    return '${(bytes / 1024).toStringAsFixed(1)} KB';
  }
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
}

class DeskPilotApp extends StatelessWidget {
  const DeskPilotApp({super.key});

  @override
  Widget build(BuildContext context) {
    final colorScheme = ColorScheme.fromSeed(
      seedColor: const Color(0xFF4AD7FF),
      brightness: Brightness.dark,
      primary: const Color(0xFF4AD7FF),
      secondary: const Color(0xFFFFB15D),
      surface: const Color(0xFF102030),
    );

    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'DeskPilot',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: colorScheme,
        scaffoldBackgroundColor: const Color(0xFF06111B),
        appBarTheme: const AppBarTheme(
          backgroundColor: Color(0xFF0C1722),
          foregroundColor: Colors.white,
          elevation: 0,
          scrolledUnderElevation: 0,
          titleTextStyle: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: Colors.white,
          ),
        ),
        cardTheme: CardThemeData(
          color: const Color(0xE60E1E2B),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(20),
          ),
        ),
        navigationBarTheme: NavigationBarThemeData(
          backgroundColor: const Color(0xFF0C1722),
          indicatorColor: const Color(0x2239D4FF),
          height: 72,
          labelTextStyle: WidgetStateProperty.resolveWith((states) {
            return TextStyle(
              fontSize: 12,
              fontWeight: states.contains(WidgetState.selected)
                  ? FontWeight.w700
                  : FontWeight.w500,
              color: states.contains(WidgetState.selected)
                  ? Colors.white
                  : const Color(0xFF8DA5BC),
            );
          }),
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            minimumSize: const Size(0, 48),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
          ),
        ),
        textButtonTheme: TextButtonThemeData(
          style: TextButton.styleFrom(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
            ),
          ),
        ),
        inputDecorationTheme: InputDecorationTheme(
          filled: true,
          fillColor: const Color(0x221E4A63),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(16),
            borderSide: BorderSide.none,
          ),
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 16,
            vertical: 16,
          ),
        ),
      ),
      home: const DeskPilotRoot(),
    );
  }
}

class DeskPilotRoot extends StatefulWidget {
  const DeskPilotRoot({super.key});

  @override
  State<DeskPilotRoot> createState() => _DeskPilotRootState();
}

class _DeskPilotRootState extends State<DeskPilotRoot>
    with WidgetsBindingObserver {
  final LocalAuthentication _localAuthentication = LocalAuthentication();

  bool _biometricLockEnabled = false;
  bool _isBooting = true;
  bool _needsUnlock = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _loadPrefs();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_biometricLockEnabled) {
      return;
    }

    if (state == AppLifecycleState.resumed && mounted) {
      setState(() => _needsUnlock = true);
      _unlock();
    }
  }

  Future<void> _loadPrefs() async {
    final prefs = await SharedPreferences.getInstance();
    final biometric = prefs.getBool(_prefsBiometricLockEnabled) ?? false;
    if (mounted) {
      setState(() {
        _biometricLockEnabled = biometric;
        _needsUnlock = biometric;
        _isBooting = false;
      });
    }

    if (biometric) {
      await _unlock();
    }
  }

  Future<void> _unlock() async {
    if (!_biometricLockEnabled) {
      setState(() => _needsUnlock = false);
      return;
    }

    try {
      final canCheck = await _localAuthentication.canCheckBiometrics;
      final available = await _localAuthentication.getAvailableBiometrics();
      if (!canCheck && available.isEmpty) {
        if (mounted) {
          setState(() => _needsUnlock = false);
        }
        return;
      }

      final authenticated = await _localAuthentication.authenticate(
        localizedReason: 'Unlock DeskPilot to control your desktop.',
        biometricOnly: false,
        persistAcrossBackgrounding: true,
      );

      if (mounted) {
        setState(() => _needsUnlock = !authenticated);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _needsUnlock = false);
      }
    }
  }

  Future<void> _setBiometricLock(bool enabled) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_prefsBiometricLockEnabled, enabled);
    if (mounted) {
      setState(() {
        _biometricLockEnabled = enabled;
        _needsUnlock = enabled;
      });
    }
    if (enabled) {
      await _unlock();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isBooting) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return StreamBuilder<User?>(
      stream: FirebaseAuth.instance.authStateChanges(),
      builder: (context, snapshot) {
        final user = snapshot.data;
        if (user == null) {
          return const _AuthScreen();
        }

        if (_needsUnlock) {
          return Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      _isDesktopController
                          ? Icons.desktop_windows_rounded
                          : Icons.phonelink_lock_rounded,
                      size: 72,
                    ),
                    const SizedBox(height: 18),
                    const Text(
                      'DeskPilot is locked',
                      style: TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'Use your device security to unlock the ${_controllerConsoleLabel()}.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _unlock,
                      child: const Text('Unlock'),
                    ),
                  ],
                ),
              ),
            ),
          );
        }

        return DeskPilotHome(
          user: user,
          biometricLockEnabled: _biometricLockEnabled,
          onBiometricLockChanged: _setBiometricLock,
        );
      },
    );
  }
}

class _AuthScreen extends StatefulWidget {
  const _AuthScreen();

  @override
  State<_AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<_AuthScreen> {
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();

  bool _isSignIn = true;
  bool _isBusy = false;
  String? _error;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final email = _emailController.text.trim();
    final password = _passwordController.text.trim();
    if (email.isEmpty || password.isEmpty) {
      setState(() => _error = 'Enter both email and password.');
      return;
    }

    setState(() {
      _isBusy = true;
      _error = null;
    });

    try {
      if (_isSignIn) {
        await FirebaseAuth.instance.signInWithEmailAndPassword(
          email: email,
          password: password,
        );
      } else {
        await FirebaseAuth.instance.createUserWithEmailAndPassword(
          email: email,
          password: password,
        );
      }
    } on FirebaseAuthException catch (error) {
      setState(() => _error = error.message ?? 'Authentication failed.');
    } finally {
      if (mounted) {
        setState(() => _isBusy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topRight,
            end: Alignment.bottomLeft,
            colors: [Color(0xFF07131F), Color(0xFF0D1F2E), Color(0xFF06111B)],
          ),
        ),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 980),
                child: Card(
                  child: Padding(
                    padding: const EdgeInsets.all(28),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'DeskPilot',
                          style: TextStyle(
                            fontSize: 34,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 10),
                        const Text(
                          'Control Codex on your computer through Firebase relay, same-account desktop sync, and local desktop approvals.',
                          style: TextStyle(
                            color: Color(0xFF9EB1C6),
                            height: 1.5,
                          ),
                        ),
                        const SizedBox(height: 24),
                        TextField(
                          controller: _emailController,
                          keyboardType: TextInputType.emailAddress,
                          decoration: const InputDecoration(labelText: 'Email'),
                        ),
                        const SizedBox(height: 14),
                        TextField(
                          controller: _passwordController,
                          obscureText: true,
                          decoration: const InputDecoration(
                            labelText: 'Password',
                          ),
                        ),
                        const SizedBox(height: 20),
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton(
                            onPressed: _isBusy ? null : _submit,
                            child: Text(
                              _isSignIn ? 'Sign in' : 'Create account',
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextButton(
                          onPressed: _isBusy
                              ? null
                              : () => setState(() {
                                  _isSignIn = !_isSignIn;
                                  _error = null;
                                }),
                          child: Text(
                            _isSignIn
                                ? 'Need an account? Create one'
                                : 'Already have an account? Sign in',
                          ),
                        ),
                        if (_error != null) ...[
                          const SizedBox(height: 12),
                          Text(
                            _error!,
                            style: const TextStyle(color: Color(0xFFFFBBC9)),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class DeskPilotHome extends StatefulWidget {
  const DeskPilotHome({
    required this.user,
    required this.biometricLockEnabled,
    required this.onBiometricLockChanged,
    super.key,
  });

  final User user;
  final bool biometricLockEnabled;
  final ValueChanged<bool> onBiometricLockChanged;

  @override
  State<DeskPilotHome> createState() => _DeskPilotHomeState();
}

class _DeskPilotHomeState extends State<DeskPilotHome>
    with WidgetsBindingObserver {
  static const _startupStepTimeout = Duration(seconds: 12);
  static const _desktopOnlineFreshnessWindow = Duration(seconds: 45);
  static const _syncRetryInterval = Duration(seconds: 8);

  final _messaging = FirebaseMessaging.instance;
  final _speech = SpeechToText();
  final _imagePicker = ImagePicker();
  final _promptController = TextEditingController();
  final _promptFocusNode = FocusNode(debugLabel: 'deskpilotPrompt');
  final _threadReplyController = TextEditingController();
  final _threadReplyFocusNode = FocusNode(debugLabel: 'deskpilotThreadReply');
  final _appSearchController = TextEditingController();
  final _customPathController = TextEditingController();
  final _socketPortController = TextEditingController(text: '3000');
  final _emulatorTextController = TextEditingController();
  final _db = FirebaseFirestore.instance;
  final _uuid = const Uuid();

  SharedPreferences? _prefs;
  StreamSubscription<RemoteMessage>? _foregroundMessages;
  StreamSubscription<String>? _tokenRefresh;
  Timer? _syncRetryTimer;

  bool _isBooting = true;
  bool _notificationsEnabled = true;
  bool _isSubmittingTask = false;
  bool _isListening = false;
  bool _isUploadingPromptMedia = false;
  bool _isUploadingReplyMedia = false;
  int _selectedTab = 1;
  String _installationId = '';
  String _selectedSandbox = 'danger-full-access';
  List<Map<String, dynamic>> _knownDesktops = const <Map<String, dynamic>>[];
  List<Map<String, dynamic>> _knownCodexThreads =
      const <Map<String, dynamic>>[];
  String? _selectedDesktopId;
  String? _accountActiveDesktopId;
  String? _pendingAccountActiveDesktopId;
  String? _selectedWorkspaceId;
  String? _selectedCodexThreadId;
  String? _selectedAgentRuntimeId;
  String _statusBanner = '';
  bool _hasPrimedTaskObserver = false;
  String? _latestTaskFingerprint;
  String? _continuationSessionId;
  String? _continuationSessionRuntimeId;
  String? _continuationThreadId;
  String? _continuationTaskId;
  String? _continuationDesktopId;
  String? _continuationWorkspaceId;
  String? _continuationPromptPreview;
  List<_PromptMediaAttachment> _promptMediaAttachments =
      const <_PromptMediaAttachment>[];
  List<_PromptMediaAttachment> _threadReplyMediaAttachments =
      const <_PromptMediaAttachment>[];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _startSyncRetryLoop();
    _bootstrap();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _syncRetryTimer?.cancel();
    _foregroundMessages?.cancel();
    _tokenRefresh?.cancel();
    _promptController.dispose();
    _promptFocusNode.dispose();
    _threadReplyController.dispose();
    _threadReplyFocusNode.dispose();
    _appSearchController.dispose();
    _customPathController.dispose();
    _socketPortController.dispose();
    _emulatorTextController.dispose();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(_retrySyncState());
    }
  }

  Future<void> _bootstrap() async {
    try {
      final prefs = await SharedPreferences.getInstance().timeout(
        _startupStepTimeout,
      );
      _prefs = prefs;
      _installationId = prefs.getString(_prefsInstallationId) ?? _uuid.v4();
      _selectedDesktopId = prefs.getString(_prefsSelectedDesktopId);
      _selectedAgentRuntimeId = prefs.getString(_prefsSelectedAgentRuntimeId);
      _notificationsEnabled =
          prefs.getBool(_prefsNotificationsEnabled) ??
          _supportsPushNotifications;
      if (!_supportsPushNotifications) {
        _notificationsEnabled = false;
        await prefs.setBool(_prefsNotificationsEnabled, false);
      }

      await prefs.setString(_prefsInstallationId, _installationId);
      await _runStartupStep(
        'create your controller profile',
        _ensureUserDoc,
        warning:
            'Signed in, but DeskPilot could not finish setting up your profile. You can keep using the app and retry later.',
      );
      await _runStartupStep(
        'sync this device',
        _syncInstallation,
        warning:
            'Signed in, but this device could not sync with DeskPilot yet. Pairing and notifications may be delayed.',
      );

      unawaited(_setupMessagingSafely());
    } catch (error, stackTrace) {
      debugPrint('DeskPilot bootstrap failed: $error\n$stackTrace');
      _setStatusBanner(
        'Signed in, but DeskPilot hit a startup issue. Close and reopen the app if your desktop does not appear.',
      );
    } finally {
      if (mounted) {
        setState(() => _isBooting = false);
      }
    }
  }

  void _startSyncRetryLoop() {
    _syncRetryTimer?.cancel();
    _syncRetryTimer = Timer.periodic(_syncRetryInterval, (_) {
      unawaited(_retrySyncState());
    });
  }

  Future<void> _retrySyncState() async {
    if (!mounted || _isBooting || _installationId.isEmpty) {
      return;
    }

    try {
      await _syncInstallation();
      final preferredDesktop = _preferredDesktop(_knownDesktops);
      final preferredDesktopId = preferredDesktop?['id']?.toString();
      if (preferredDesktopId != null &&
          preferredDesktopId.isNotEmpty &&
          preferredDesktopId != _accountActiveDesktopId) {
        await _syncActiveDesktopSelection(preferredDesktopId);
      } else if (preferredDesktopId != null &&
          preferredDesktopId.isNotEmpty &&
          preferredDesktopId != _selectedDesktopId) {
        _selectedDesktopId = preferredDesktopId;
        await _prefs?.setString(_prefsSelectedDesktopId, preferredDesktopId);
      }
    } catch (error, stackTrace) {
      debugPrint('DeskPilot retry sync failed: $error\n$stackTrace');
    }
  }

  Future<void> _runStartupStep(
    String label,
    Future<void> Function() action, {
    required String warning,
  }) async {
    try {
      await action().timeout(_startupStepTimeout);
    } catch (error, stackTrace) {
      debugPrint('DeskPilot failed to $label: $error\n$stackTrace');
      _setStatusBanner(warning);
    }
  }

  void _setStatusBanner(String message) {
    if (!mounted) {
      return;
    }
    setState(() => _statusBanner = message);
  }

  Future<void> _setupMessagingSafely() async {
    if (!_supportsPushNotifications || !_notificationsEnabled) {
      return;
    }
    try {
      await _setupMessaging().timeout(_startupStepTimeout);
    } catch (error, stackTrace) {
      debugPrint('DeskPilot messaging setup failed: $error\n$stackTrace');
      _setStatusBanner(
        'DeskPilot is ready, but push notifications are not available on this device yet.',
      );
    }
  }

  Future<void> _ensureUserDoc() {
    return _db.collection('users').doc(widget.user.uid).set({
      'email': widget.user.email,
      'displayName': widget.user.email?.split('@').first ?? 'DeskPilot user',
      'updatedAt': FieldValue.serverTimestamp(),
      'createdAt': FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  Future<void> _setupMessaging() async {
    if (!_supportsPushNotifications || !_notificationsEnabled) {
      return;
    }

    final settings = await _messaging.requestPermission(
      alert: true,
      announcement: false,
      badge: true,
      provisional: false,
      sound: true,
    );

    if (settings.authorizationStatus == AuthorizationStatus.denied) {
      _setStatusBanner('Notifications are disabled on this device.');
      return;
    }

    final token = await _messaging.getToken().timeout(
      _startupStepTimeout,
      onTimeout: () => null,
    );
    if (token != null) {
      await _syncInstallation(fcmToken: token);
    }

    _foregroundMessages ??= FirebaseMessaging.onMessage.listen((message) {
      if (!mounted) {
        return;
      }
      final body =
          message.notification?.body ??
          message.data['body'] ??
          'DeskPilot update received.';
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(body.toString())));
    });

    _tokenRefresh ??= _messaging.onTokenRefresh.listen((token) {
      _syncInstallation(fcmToken: token);
    });
  }

  Future<void> _syncInstallation({String? fcmToken}) async {
    final docRef = _db.collection('mobileInstallations').doc(_installationId);
    final current = await docRef.get();
    final currentData = current.data();

    await docRef.set({
      'ownerUid': widget.user.uid,
      'name': _controllerInstallationName(),
      'platform': Platform.operatingSystem,
      'clientKind': _isDesktopController ? 'desktop' : 'mobile',
      'pairedDesktopIds': currentData != null
          ? currentData['pairedDesktopIds'] ?? <String>[]
          : <String>[],
      'notificationsEnabled': _notificationsEnabled,
      'notificationsSupported': _supportsPushNotifications,
      'fcmToken':
          fcmToken ?? (currentData != null ? currentData['fcmToken'] : null),
      'lastSeenAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
      'createdAt': currentData != null && currentData['createdAt'] != null
          ? currentData['createdAt']
          : FieldValue.serverTimestamp(),
    }, SetOptions(merge: true));
  }

  String _attachmentFileName(XFile file, String fallbackPrefix) {
    final provided = file.name.trim();
    if (provided.isNotEmpty) {
      return provided;
    }
    final pathSegments = file.path.split(Platform.pathSeparator);
    final fromPath = pathSegments.isNotEmpty ? pathSegments.last.trim() : '';
    if (fromPath.isNotEmpty) {
      return fromPath;
    }
    return '$fallbackPrefix-${_uuid.v4()}';
  }

  Future<void> _pickAndUploadPromptMedia({
    required bool video,
    required bool forReply,
  }) async {
    if (forReply ? _isUploadingReplyMedia : _isUploadingPromptMedia) {
      return;
    }

    try {
      setState(() {
        if (forReply) {
          _isUploadingReplyMedia = true;
        } else {
          _isUploadingPromptMedia = true;
        }
      });

      final XFile? file = video
          ? await _imagePicker.pickVideo(source: ImageSource.gallery)
          : await _imagePicker.pickImage(
              source: ImageSource.gallery,
              imageQuality: 84,
              maxWidth: 2400,
            );
      if (file == null) {
        return;
      }

      final attachmentId = _uuid.v4();
      final name = _attachmentFileName(file, video ? 'video' : 'image');
      final extension = name.contains('.') ? name.split('.').last : '';
      final storagePath =
          'users/${widget.user.uid}/prompt_media/$attachmentId'
          '${extension.isEmpty ? '' : '.$extension'}';
      final uploadFile = File(file.path);
      final metadata = SettableMetadata(
        contentType: video
            ? 'video/${extension.isEmpty ? 'mp4' : extension}'
            : 'image/${extension.isEmpty ? 'jpeg' : extension}',
      );
      final task = FirebaseStorage.instance
          .ref()
          .child(storagePath)
          .putFile(uploadFile, metadata);
      await task;
      final downloadUrl = await FirebaseStorage.instance
          .ref()
          .child(storagePath)
          .getDownloadURL();
      final sizeBytes = await file.length();
      final attachment = _PromptMediaAttachment(
        id: attachmentId,
        name: name,
        kind: video ? 'video' : 'image',
        contentType:
            metadata.contentType ?? (video ? 'video/mp4' : 'image/jpeg'),
        downloadUrl: downloadUrl,
        storagePath: storagePath,
        sizeBytes: sizeBytes,
      );

      if (!mounted) {
        return;
      }
      setState(() {
        final current = forReply
            ? [..._threadReplyMediaAttachments]
            : [..._promptMediaAttachments];
        current.add(attachment);
        if (forReply) {
          _threadReplyMediaAttachments = current;
        } else {
          _promptMediaAttachments = current;
        }
      });
      _showMessage('${attachment.name} attached.');
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not upload that media.');
    } catch (error) {
      _showMessage('DeskPilot could not upload that media.');
    } finally {
      if (mounted) {
        setState(() {
          if (forReply) {
            _isUploadingReplyMedia = false;
          } else {
            _isUploadingPromptMedia = false;
          }
        });
      }
    }
  }

  void _removePromptMediaAttachment(
    String attachmentId, {
    required bool forReply,
  }) {
    setState(() {
      if (forReply) {
        _threadReplyMediaAttachments = _threadReplyMediaAttachments
            .where((attachment) => attachment.id != attachmentId)
            .toList();
      } else {
        _promptMediaAttachments = _promptMediaAttachments
            .where((attachment) => attachment.id != attachmentId)
            .toList();
      }
    });
  }

  void _clearPromptMedia({required bool forReply}) {
    setState(() {
      if (forReply) {
        _threadReplyMediaAttachments = const <_PromptMediaAttachment>[];
      } else {
        _promptMediaAttachments = const <_PromptMediaAttachment>[];
      }
    });
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _desktopStream() {
    return _db
        .collection('desktopDevices')
        .where('ownerUid', isEqualTo: widget.user.uid)
        .snapshots();
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>> _userDocumentStream() {
    return _db.collection('users').doc(widget.user.uid).snapshots();
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>>? _desktopDocumentStream(
    String? desktopId,
  ) {
    if (desktopId == null || desktopId.isEmpty) {
      return null;
    }

    return _db.collection('desktopDevices').doc(desktopId).snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _taskStream([String? desktopId]) {
    Query<Map<String, dynamic>> query = _db
        .collection('desktopTasks')
        .where('ownerUid', isEqualTo: widget.user.uid);
    if (desktopId != null && desktopId.isNotEmpty) {
      query = query.where('desktopDeviceId', isEqualTo: desktopId);
    }
    return query.orderBy('updatedAt', descending: true).limit(50).snapshots();
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>>? _taskDocumentStream(
    String? taskId,
  ) {
    if (taskId == null || taskId.isEmpty) {
      return null;
    }

    return _db.collection('desktopTasks').doc(taskId).snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>> _codexThreadStream([
    String? desktopId,
  ]) {
    Query<Map<String, dynamic>> query = _db
        .collection('codexThreads')
        .where('ownerUid', isEqualTo: widget.user.uid);
    if (desktopId != null && desktopId.isNotEmpty) {
      query = query.where('desktopDeviceId', isEqualTo: desktopId);
    }
    return query.orderBy('updatedAt', descending: true).limit(200).snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>>? _codexThreadEventStream(
    String? threadId,
  ) {
    if (threadId == null || threadId.isEmpty) {
      return null;
    }

    return _db
        .collection('codexThreads')
        .doc(threadId)
        .collection('events')
        .orderBy('ordinal')
        .limit(300)
        .snapshots();
  }

  Stream<QuerySnapshot<Map<String, dynamic>>>? _emulatorSessionStream(
    String? desktopId,
  ) {
    if (desktopId == null || desktopId.isEmpty) {
      return null;
    }

    return _db
        .collection('emulatorSessions')
        .where('ownerUid', isEqualTo: widget.user.uid)
        .where('desktopDeviceId', isEqualTo: desktopId)
        .snapshots();
  }

  Stream<DocumentSnapshot<Map<String, dynamic>>>? _terminalSessionStream(
    String? terminalId,
  ) {
    if (terminalId == null || terminalId.isEmpty) {
      return null;
    }

    return _db.collection('desktopTerminals').doc(terminalId).snapshots();
  }

  Future<void> _setSelectedDesktop(String? desktopId) async {
    if (desktopId == null) {
      return;
    }
    setState(() => _selectedDesktopId = desktopId);
    await _prefs?.setString(_prefsSelectedDesktopId, desktopId);
    await _syncActiveDesktopSelection(desktopId);
  }

  Future<void> _syncActiveDesktopSelection(String? desktopId) async {
    if (desktopId == null || desktopId.isEmpty) {
      return;
    }
    if (_accountActiveDesktopId == desktopId ||
        _pendingAccountActiveDesktopId == desktopId) {
      return;
    }
    _pendingAccountActiveDesktopId = desktopId;
    try {
      await _db.collection('users').doc(widget.user.uid).set({
        'activeDesktopId': desktopId,
        'activeDesktopUpdatedAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      _accountActiveDesktopId = desktopId;
    } finally {
      if (_pendingAccountActiveDesktopId == desktopId) {
        _pendingAccountActiveDesktopId = null;
      }
    }
  }

  void _setSelectedCodexThread(String? threadId) {
    if (threadId == null || threadId.isEmpty) {
      return;
    }
    setState(() {
      _selectedCodexThreadId = threadId;
      _threadReplyController.clear();
    });
  }

  Future<void> _toggleNotifications(bool enabled) async {
    if (!_supportsPushNotifications) {
      await _prefs?.setBool(_prefsNotificationsEnabled, false);
      setState(() => _notificationsEnabled = false);
      await _syncInstallation();
      _showMessage(
        'Push notifications are currently available on Android and iOS only.',
      );
      return;
    }
    setState(() => _notificationsEnabled = enabled);
    await _prefs?.setBool(_prefsNotificationsEnabled, enabled);
    await _syncInstallation();
    if (enabled) {
      await _setupMessagingSafely();
    }
  }

  Future<void> _pairDesktopFromQr() async {
    final result = await Navigator.of(context).push<String>(
      MaterialPageRoute(
        builder: (_) =>
            _PairScannerScreen(scannerEnabled: _supportsQrPairScanner),
      ),
    );

    if (!mounted || result == null || result.isEmpty) {
      return;
    }

    final uri = Uri.tryParse(result);
    final sessionId = uri?.queryParameters['session'];
    final desktopIdFromQr = uri?.queryParameters['desktop'];
    if (sessionId == null || desktopIdFromQr == null) {
      _showMessage(
        'That pairing link is not a valid DeskPilot pairing session.',
      );
      return;
    }

    try {
      final pairingRef = _db.collection('pairingSessions').doc(sessionId);
      final pairingDoc = await pairingRef.get();
      if (!pairingDoc.exists) {
        _showMessage('This pairing session no longer exists.');
        return;
      }

      final data = pairingDoc.data()!;
      if (data['ownerUid'] != widget.user.uid) {
        _showMessage(
          'Sign in with the same DeskPilot account on both devices first.',
        );
        return;
      }

      final sessionState = data['state']?.toString() ?? 'pending';
      if (sessionState != 'pending') {
        _showMessage(
          'This pairing session has already been used. Generate a fresh QR code on the desktop.',
        );
        return;
      }

      final expiresAt = data['expiresAt'];
      if (expiresAt is Timestamp &&
          expiresAt.toDate().isBefore(DateTime.now())) {
        _showMessage('This pairing session has expired.');
        return;
      }

      final desktopId = data['desktopDeviceId']?.toString() ?? desktopIdFromQr;
      if (desktopId.isEmpty) {
        _showMessage(
          'This pairing session is missing its desktop target. Generate a new QR code.',
        );
        return;
      }

      final batch = _db.batch();
      batch.update(pairingRef, {
        'state': 'claimed',
        'claimedInstallationId': _installationId,
        'claimedAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      batch.set(
        _db.collection('mobileInstallations').doc(_installationId),
        {
          'ownerUid': widget.user.uid,
          'name': _controllerInstallationName(),
          'platform': Platform.operatingSystem,
          'clientKind': _isDesktopController ? 'desktop' : 'mobile',
          'notificationsEnabled': _notificationsEnabled,
          'notificationsSupported': _supportsPushNotifications,
          'pairedDesktopIds': FieldValue.arrayUnion([desktopId]),
          'updatedAt': FieldValue.serverTimestamp(),
          'createdAt': FieldValue.serverTimestamp(),
        },
        SetOptions(merge: true),
      );
      batch.set(_db.collection('desktopDevices').doc(desktopId), {
        'ownerUid': widget.user.uid,
        'pairedInstallationIds': FieldValue.arrayUnion([_installationId]),
        'updatedAt': FieldValue.serverTimestamp(),
        'createdAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
      await batch.commit();

      await _setSelectedDesktop(desktopId);
      _showMessage('Desktop paired successfully.');
    } on FirebaseException catch (error) {
      debugPrint('DeskPilot pairing failed: ${error.code} ${error.message}');
      _showMessage(
        error.message ??
            'DeskPilot could not finish pairing. Generate a new QR code and try again.',
      );
    } catch (error, stackTrace) {
      debugPrint('DeskPilot pairing failed: $error\n$stackTrace');
      _showMessage(
        'DeskPilot could not finish pairing. Generate a new QR code and try again.',
      );
    }
  }

  Future<void> _submitTask(Map<String, dynamic>? selectedDesktop) async {
    var desktop = selectedDesktop ?? _preferredDesktop(_knownDesktops);
    if (desktop == null) {
      _showMessage('Pair a desktop first.');
      return;
    }

    final preferredOnlineDesktop = _preferredDesktop(_knownDesktops);
    if (!_isDesktopOnline(desktop) &&
        preferredOnlineDesktop != null &&
        preferredOnlineDesktop['id']?.toString() != desktop['id']?.toString()) {
      desktop = preferredOnlineDesktop;
      unawaited(_setSelectedDesktop(desktop['id']?.toString()));
    }
    if (!_isDesktopOnline(desktop)) {
      _showMessage(
        'DeskPilot is not connected to a live desktop right now. Wait for the desktop to come online, then try again.',
      );
      return;
    }

    final prompt = _promptController.text.trim();
    if (prompt.isEmpty) {
      _showMessage('Write a prompt first.');
      return;
    }
    if (_isUploadingPromptMedia) {
      _showMessage('DeskPilot is still uploading your prompt media.');
      return;
    }

    if ((_continuationSessionId != null || _continuationTaskId != null) &&
        _continuationDesktopId != null &&
        desktop['id']?.toString() != _continuationDesktopId) {
      final resumedDesktop = _knownDesktops.where(
        (entry) => entry['id']?.toString() == _continuationDesktopId,
      );
      if (resumedDesktop.isNotEmpty && _isDesktopOnline(resumedDesktop.first)) {
        desktop = resumedDesktop.first;
        unawaited(_setSelectedDesktop(desktop['id']?.toString()));
      } else {
        _showMessage(
          'The desktop for this saved continuation is not online right now.',
        );
        return;
      }
    }

    final workspaces = (desktop['workspaces'] as List<dynamic>? ?? const [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();

    Map<String, dynamic>? workspace;
    if (_selectedWorkspaceId != null) {
      workspace = workspaces.firstWhere(
        (entry) => entry['id'] == _selectedWorkspaceId,
        orElse: () => <String, dynamic>{},
      );
      if (workspace.isEmpty) {
        workspace = null;
      }
    }
    if (workspace == null && _continuationWorkspaceId != null) {
      workspace = workspaces.firstWhere(
        (entry) => entry['id'] == _continuationWorkspaceId,
        orElse: () => <String, dynamic>{},
      );
      if (workspace.isEmpty) {
        workspace = null;
      }
    }
    workspace ??= workspaces.isNotEmpty ? workspaces.first : null;

    final supportsCustomPaths = desktop['supportsCustomPaths'] == true;
    final customPath = _customPathController.text.trim();
    final workspacePath = supportsCustomPaths && customPath.isNotEmpty
        ? customPath
        : workspace?['path']?.toString();

    if (workspacePath == null || workspacePath.isEmpty) {
      _showMessage('Choose a workspace or enter a custom path.');
      return;
    }

    setState(() => _isSubmittingTask = true);

    try {
      await _queueDesktopTask(
        desktopId: desktop['id']?.toString() ?? '',
        prompt: prompt,
        agentRuntimeId: _effectiveAgentRuntimeId(
          desktop,
          requiresCodex:
              _continuationSessionRuntimeId == 'codex' &&
              (_continuationSessionId != null || _continuationTaskId != null),
          forcedRuntimeId: _continuationSessionRuntimeId,
        ),
        workspaceId: workspace?['id']?.toString(),
        workspaceName:
            workspace?['name']?.toString() ??
            (customPath.isNotEmpty ? 'Custom path' : 'Workspace'),
        workspacePath: workspacePath,
        sandboxMode: _selectedSandbox,
        resumeSessionId: _continuationSessionId,
        resumeSessionRuntimeId: _continuationSessionRuntimeId,
        resumeThreadId: _continuationThreadId,
        continuedFromTaskId: _continuationTaskId,
        replyToPrompt: _continuationPromptPreview,
        attachments: _promptMediaAttachments,
      );

      _promptController.clear();
      _customPathController.clear();
      _clearPromptMedia(forReply: false);
      _clearContinuation();
      _showMessage('Task sent to the desktop.');
      if (mounted) {
        setState(() {
          _selectedTab = 1;
        });
        _focusPromptComposer();
      }
    } finally {
      if (mounted) {
        setState(() => _isSubmittingTask = false);
      }
    }
  }

  Future<void> _queueDesktopTask({
    required String desktopId,
    required String prompt,
    required String workspacePath,
    String? agentRuntimeId,
    String? workspaceId,
    String? workspaceName,
    String? sandboxMode,
    String? resumeSessionId,
    String? resumeSessionRuntimeId,
    String? resumeThreadId,
    String? continuedFromTaskId,
    String? replyToPrompt,
    List<_PromptMediaAttachment> attachments = const <_PromptMediaAttachment>[],
  }) async {
    await _db.collection('desktopTasks').add({
      'ownerUid': widget.user.uid,
      'desktopDeviceId': desktopId,
      'mobileInstallationId': _installationId,
      'prompt': prompt,
      'agentRuntimeId': agentRuntimeId ?? 'codex',
      'workspaceId': workspaceId,
      'workspaceName': workspaceName ?? 'Workspace',
      'workspacePath': workspacePath,
      'sandboxMode': sandboxMode ?? _selectedSandbox,
      if (resumeSessionId != null && resumeSessionId.isNotEmpty)
        'resumeSessionId': resumeSessionId,
      if (resumeSessionRuntimeId != null && resumeSessionRuntimeId.isNotEmpty)
        'resumeSessionRuntimeId': resumeSessionRuntimeId,
      if (resumeThreadId != null && resumeThreadId.isNotEmpty)
        'resumeThreadId': resumeThreadId,
      if (continuedFromTaskId != null && continuedFromTaskId.isNotEmpty)
        'continuedFromTaskId': continuedFromTaskId,
      if (replyToPrompt != null && replyToPrompt.isNotEmpty)
        'replyToPrompt': replyToPrompt,
      if (attachments.isNotEmpty)
        'mediaAttachments': attachments.map((item) => item.toMap()).toList(),
      'status': 'queued',
      'logs': <String>[],
      'events': <Map<String, dynamic>>[],
      'createdAt': FieldValue.serverTimestamp(),
      'updatedAt': FieldValue.serverTimestamp(),
    });
  }

  Future<void> _toggleVoiceInput() async {
    if (_isListening) {
      await _speech.stop();
      if (mounted) {
        setState(() => _isListening = false);
      }
      return;
    }

    final available = await _speech.initialize();
    if (!available) {
      _showMessage('Voice input is not available on this device.');
      return;
    }

    setState(() => _isListening = true);
    await _speech.listen(
      onResult: (result) {
        _promptController.text = result.recognizedWords;
        _promptController.selection = TextSelection.collapsed(
          offset: _promptController.text.length,
        );
        if (result.finalResult && mounted) {
          setState(() => _isListening = false);
        }
      },
    );
  }

  void _focusPromptComposer() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _promptFocusNode.requestFocus();
    });
  }

  void _focusThreadReplyComposer() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      _threadReplyFocusNode.requestFocus();
    });
  }

  void _dismissKeyboard() {
    FocusManager.instance.primaryFocus?.unfocus();
  }

  void _showMessage(String message) {
    if (!mounted) {
      return;
    }
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(SnackBar(content: Text(message)));
  }

  List<Map<String, dynamic>> _desktopAgentRuntimes(
    Map<String, dynamic>? desktop, {
    bool taskExecutionOnly = false,
  }) {
    final runtimes =
        (desktop?['agentRuntimes'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((entry) => entry.cast<String, dynamic>())
            .toList();
    if (!taskExecutionOnly) {
      return runtimes;
    }

    return runtimes
        .where((runtime) => runtime['supportsTaskExecution'] == true)
        .toList();
  }

  String _taskSessionId(Map<String, dynamic> task) {
    return task['sessionId']?.toString().trim().isNotEmpty == true
        ? task['sessionId']?.toString().trim() ?? ''
        : task['threadId']?.toString().trim() ?? '';
  }

  String _taskSessionRuntimeId(Map<String, dynamic> task) {
    final runtimeId =
        task['sessionRuntimeId']?.toString().trim().isNotEmpty == true
        ? task['sessionRuntimeId']?.toString().trim()
        : task['agentRuntimeId']?.toString().trim().isNotEmpty == true
        ? task['agentRuntimeId']?.toString().trim()
        : task['threadId']?.toString().trim().isNotEmpty == true
        ? 'codex'
        : 'codex';
    return runtimeId ?? 'codex';
  }

  bool _taskSupportsSessionResume(Map<String, dynamic> task) {
    if (task['supportsSessionResume'] == true) {
      return true;
    }
    final sessionId = _taskSessionId(task);
    if (sessionId.isNotEmpty) {
      return true;
    }
    return _taskSessionRuntimeId(task) == 'codex';
  }

  String _effectiveAgentRuntimeId(
    Map<String, dynamic>? desktop, {
    bool requiresCodex = false,
    String? forcedRuntimeId,
  }) {
    if (requiresCodex) {
      return 'codex';
    }

    final runtimes = _desktopAgentRuntimes(desktop, taskExecutionOnly: true);
    final normalizedForcedRuntimeId = forcedRuntimeId?.trim();
    if (normalizedForcedRuntimeId != null &&
        normalizedForcedRuntimeId.isNotEmpty &&
        runtimes.any(
          (runtime) => runtime['id']?.toString() == normalizedForcedRuntimeId,
        )) {
      return normalizedForcedRuntimeId;
    }

    final selectedRuntimeId = _selectedAgentRuntimeId?.trim();
    if (selectedRuntimeId != null &&
        selectedRuntimeId.isNotEmpty &&
        runtimes.any((runtime) => runtime['id']?.toString() == selectedRuntimeId)) {
      return selectedRuntimeId;
    }

    final preferredRuntimeId = desktop?['preferredAgentRuntimeId']?.toString().trim();
    if (preferredRuntimeId != null &&
        preferredRuntimeId.isNotEmpty &&
        runtimes.any((runtime) => runtime['id']?.toString() == preferredRuntimeId)) {
      return preferredRuntimeId;
    }

    if (runtimes.isNotEmpty) {
      return runtimes.first['id']?.toString() ?? 'codex';
    }

    return 'codex';
  }

  void _maybeSurfaceTaskUpdate(List<Map<String, dynamic>> tasks) {
    if (tasks.isEmpty) {
      return;
    }

    final latestTask = tasks.first;
    final latestId = latestTask['id']?.toString();
    final latestStatus = latestTask['status']?.toString() ?? 'queued';
    if (latestId == null || latestId.isEmpty) {
      return;
    }

    final fingerprint = '$latestId:$latestStatus';
    if (!_hasPrimedTaskObserver) {
      _hasPrimedTaskObserver = true;
      _latestTaskFingerprint = fingerprint;
      return;
    }

    if (_latestTaskFingerprint == fingerprint) {
      return;
    }
    _latestTaskFingerprint = fingerprint;

    if (!{'completed', 'failed', 'waiting_approval'}.contains(latestStatus)) {
      return;
    }

    final prompt = latestTask['prompt']?.toString().trim() ?? 'Latest task';
    final promptPreview = prompt.length > 54
        ? '${prompt.substring(0, 54)}...'
        : prompt;
    final message = switch (latestStatus) {
      'completed' => 'Task completed: $promptPreview',
      'failed' => 'Task failed: $promptPreview',
      'waiting_approval' => 'Desktop approval needed: $promptPreview',
      _ => promptPreview,
    };

    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(
          content: Text(message),
          action: SnackBarAction(
            label: 'Open',
            onPressed: () {
              if (!mounted) {
                return;
              }
              setState(() => _selectedTab = 1);
            },
          ),
        ),
      );
    });
  }

  int _desktopSortScore(Map<String, dynamic> desktop) {
    final updatedMillis = _desktopPresenceMillis(desktop);
    final onlineBonus = _isDesktopOnline(desktop) ? 1 << 50 : 0;
    return onlineBonus + updatedMillis;
  }

  int _desktopPresenceMillis(Map<String, dynamic> desktop) {
    final dynamic lastSeenAt = desktop['lastSeenAt'];
    if (lastSeenAt is Timestamp) {
      return lastSeenAt.toDate().millisecondsSinceEpoch;
    }
    if (lastSeenAt is DateTime) {
      return lastSeenAt.millisecondsSinceEpoch;
    }
    if (lastSeenAt is String) {
      return DateTime.tryParse(lastSeenAt)?.millisecondsSinceEpoch ?? 0;
    }

    final dynamic updatedAt = desktop['updatedAt'];
    if (updatedAt is Timestamp) {
      return updatedAt.toDate().millisecondsSinceEpoch;
    }
    if (updatedAt is DateTime) {
      return updatedAt.millisecondsSinceEpoch;
    }
    if (updatedAt is String) {
      return DateTime.tryParse(updatedAt)?.millisecondsSinceEpoch ?? 0;
    }
    return 0;
  }

  bool _isDesktopOnline(Map<String, dynamic> desktop) {
    final appearsOnline =
        desktop['status']?.toString() == 'online' || desktop['online'] == true;
    if (!appearsOnline) {
      return false;
    }

    final presenceMillis = _desktopPresenceMillis(desktop);
    if (presenceMillis == 0) {
      return false;
    }

    final cutoff = DateTime.now()
        .subtract(_desktopOnlineFreshnessWindow)
        .millisecondsSinceEpoch;
    return presenceMillis >= cutoff;
  }

  List<Map<String, dynamic>> _normalizedDesktops(
    List<Map<String, dynamic>> desktops,
  ) {
    final ordered = [...desktops];
    ordered.sort(
      (a, b) => _desktopSortScore(b).compareTo(_desktopSortScore(a)),
    );
    return ordered;
  }

  Map<String, dynamic>? _preferredDesktop(List<Map<String, dynamic>> desktops) {
    if (desktops.isEmpty) {
      return null;
    }

    if (_accountActiveDesktopId != null &&
        _accountActiveDesktopId!.isNotEmpty) {
      for (final desktop in desktops) {
        if (desktop['id']?.toString() == _accountActiveDesktopId &&
            _isDesktopOnline(desktop)) {
          return desktop;
        }
      }
    }

    if (_selectedDesktopId != null) {
      for (final desktop in desktops) {
        if (desktop['id']?.toString() == _selectedDesktopId &&
            _isDesktopOnline(desktop)) {
          return desktop;
        }
      }
    }

    for (final desktop in desktops) {
      if (_isDesktopOnline(desktop)) {
        return desktop;
      }
    }

    return desktops.first;
  }

  Map<String, dynamic>? _desktopForId(String? desktopId) {
    if (desktopId == null || desktopId.isEmpty) {
      return null;
    }
    for (final desktop in _knownDesktops) {
      if (desktop['id']?.toString() == desktopId) {
        return desktop;
      }
    }
    return null;
  }

  bool _taskCountsAsRunning(Map<String, dynamic> task) {
    final status = task['status']?.toString() ?? '';
    return {'queued', 'running', 'waiting_approval'}.contains(status);
  }

  bool _taskCanQueueReply(Map<String, dynamic> task) {
    if (!_taskSupportsSessionResume(task)) {
      return false;
    }
    final sessionId = _taskSessionId(task);
    if (sessionId.isNotEmpty) {
      return true;
    }
    return _taskCountsAsRunning(task);
  }

  Map<String, dynamic>? _preferredCodexThread(
    List<Map<String, dynamic>> threads,
  ) {
    if (threads.isEmpty) {
      return null;
    }

    if (_selectedCodexThreadId != null) {
      for (final thread in threads) {
        if (thread['id']?.toString() == _selectedCodexThreadId) {
          return thread;
        }
      }
    }

    return threads.first;
  }

  Map<String, dynamic>? _codexThreadForId(String? threadId) {
    if (threadId == null || threadId.isEmpty) {
      return null;
    }
    for (final thread in _knownCodexThreads) {
      if (thread['id']?.toString() == threadId) {
        return thread;
      }
    }
    return null;
  }

  Future<Map<String, dynamic>?> _waitForCodexThread(
    String? threadId, {
    Duration timeout = const Duration(seconds: 4),
  }) async {
    if (threadId == null || threadId.isEmpty) {
      return null;
    }

    final cached = _codexThreadForId(threadId);
    if (cached != null) {
      return cached;
    }

    final deadline = DateTime.now().add(timeout);
    final docRef = _db.collection('codexThreads').doc(threadId);

    while (DateTime.now().isBefore(deadline)) {
      final snapshot = await docRef.get();
      if (snapshot.exists) {
        return {'id': snapshot.id, ...?snapshot.data()};
      }
      await Future<void>.delayed(const Duration(milliseconds: 350));
      final refreshed = _codexThreadForId(threadId);
      if (refreshed != null) {
        return refreshed;
      }
    }

    return _codexThreadForId(threadId);
  }

  Map<String, dynamic> _taskBackedCodexThreadShell(Map<String, dynamic> task) {
    final prompt = task['prompt']?.toString().trim() ?? '';
    final replyTarget = task['replyToPrompt']?.toString().trim() ?? '';
    final finalMessage = task['finalMessage']?.toString().trim() ?? '';
    return {
      'id': task['threadId']?.toString() ?? '',
      'title': replyTarget.isNotEmpty
          ? replyTarget
          : prompt.isNotEmpty
          ? prompt
          : 'Codex thread',
      'lastUserMessage': replyTarget.isNotEmpty ? replyTarget : prompt,
      'lastAssistantMessage': finalMessage,
      'desktopDeviceId': task['desktopDeviceId']?.toString() ?? '',
      'cwd': task['workspacePath']?.toString().trim().isNotEmpty == true
          ? task['workspacePath']?.toString() ?? ''
          : task['cwd']?.toString() ?? '',
      'source': 'codex',
      'updatedAt': task['updatedAt'],
    };
  }

  bool _isCodexThreadArchived(Map<String, dynamic> thread) {
    return thread['archived'] == true ||
        thread['archivedAt'] != null ||
        thread['clearedAt'] != null;
  }

  void _resetContinuationState() {
    _continuationSessionId = null;
    _continuationSessionRuntimeId = null;
    _continuationThreadId = null;
    _continuationTaskId = null;
    _continuationDesktopId = null;
    _continuationWorkspaceId = null;
    _continuationPromptPreview = null;
  }

  void _syncContinuationWithThreadSnapshot({
    required String? activeDesktopId,
    required List<Map<String, dynamic>> allThreads,
  }) {
    final continuationThreadId = _continuationThreadId;
    final continuationDesktopId = _continuationDesktopId;
    if (continuationThreadId == null ||
        continuationThreadId.isEmpty ||
        continuationDesktopId == null ||
        continuationDesktopId.isEmpty ||
        activeDesktopId == null ||
        activeDesktopId != continuationDesktopId) {
      return;
    }

    Map<String, dynamic>? matchingThread;
    for (final thread in allThreads) {
      if (thread['id']?.toString() == continuationThreadId) {
        matchingThread = thread;
        break;
      }
    }

    if (matchingThread == null || _isCodexThreadArchived(matchingThread)) {
      _resetContinuationState();
    }
  }

  List<Map<String, dynamic>> _visibleCodexThreads(
    List<Map<String, dynamic>> threads,
  ) {
    final visible = threads
        .where((thread) => !_isCodexThreadArchived(thread))
        .toList(growable: false);
    visible.sort((a, b) {
      final aLive = a['liveStatus']?.toString() == 'running';
      final bLive = b['liveStatus']?.toString() == 'running';
      if (aLive != bLive) {
        return bLive ? 1 : -1;
      }
      final aTime = _codexThreadSortMillis(a);
      final bTime = _codexThreadSortMillis(b);
      return bTime.compareTo(aTime);
    });
    return visible;
  }

  int _codexThreadSortMillis(Map<String, dynamic> thread) {
    final candidates = <dynamic>[
      thread['activeTaskUpdatedAt'],
      thread['updatedAt'],
      thread['sourceUpdatedAt'],
      thread['mirrorUpdatedAt'],
      thread['syncedAt'],
      thread['createdAt'],
    ];
    for (final candidate in candidates) {
      final millis = _timestampMillis(candidate);
      if (millis > 0) {
        return millis;
      }
    }
    return 0;
  }

  int _timestampMillis(dynamic value) {
    if (value is Timestamp) {
      return value.toDate().millisecondsSinceEpoch;
    }
    if (value is DateTime) {
      return value.millisecondsSinceEpoch;
    }
    if (value is String) {
      return DateTime.tryParse(value)?.millisecondsSinceEpoch ?? 0;
    }
    return 0;
  }

  Future<void> _clearCodexThread(Map<String, dynamic> thread) async {
    final threadId = thread['id']?.toString() ?? '';
    if (threadId.isEmpty) {
      _showMessage('This thread is missing its identifier.');
      return;
    }

    try {
      await _db.collection('codexThreads').doc(threadId).set({
        'ownerUid': widget.user.uid,
        'archived': true,
        'archivedAt': FieldValue.serverTimestamp(),
        'archivedBy': 'mobile',
        'archivedInstallationId': _installationId,
        'updatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      if (mounted) {
        setState(() {
          if (_selectedCodexThreadId == threadId) {
            _selectedCodexThreadId = null;
          }
          if (_continuationThreadId == threadId) {
            _resetContinuationState();
          }
        });
      }
      _showMessage('Thread cleared from DeskPilot.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not clear that thread right now.',
      );
    }
  }

  Future<void> _restoreClearedThreads() async {
    final archivedThreads = _knownCodexThreads
        .where(_isCodexThreadArchived)
        .toList();
    if (archivedThreads.isEmpty) {
      _showMessage('There are no cleared threads to restore.');
      return;
    }

    try {
      final batch = _db.batch();
      for (final thread in archivedThreads) {
        final threadId = thread['id']?.toString() ?? '';
        if (threadId.isEmpty) {
          continue;
        }
        batch.set(_db.collection('codexThreads').doc(threadId), {
          'archived': false,
          'archivedAt': null,
          'archivedBy': null,
          'archivedInstallationId': null,
          'clearedAt': null,
          'updatedAt': FieldValue.serverTimestamp(),
        }, SetOptions(merge: true));
      }
      await batch.commit();
      _showMessage('Cleared threads restored.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ??
            'DeskPilot could not restore your cleared threads right now.',
      );
    }
  }

  String? _workspaceIdForPath(
    Map<String, dynamic>? desktop,
    String? targetPath,
  ) {
    if (desktop == null || targetPath == null || targetPath.isEmpty) {
      return null;
    }

    final workspaces = (desktop['workspaces'] as List<dynamic>? ?? const [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>());

    for (final workspace in workspaces) {
      if (workspace['path']?.toString() == targetPath) {
        return workspace['id']?.toString();
      }
    }
    return null;
  }

  void _replyToCodexThread(Map<String, dynamic> thread) {
    final threadId = thread['id']?.toString() ?? '';
    final desktopId = thread['desktopDeviceId']?.toString() ?? '';
    if (threadId.isEmpty || desktopId.isEmpty) {
      _showMessage(
        'This Codex thread is missing its desktop routing information.',
      );
      return;
    }

    Map<String, dynamic>? desktop;
    for (final entry in _knownDesktops) {
      if (entry['id']?.toString() == desktopId) {
        desktop = entry;
        break;
      }
    }
    final cwd = thread['cwd']?.toString() ?? '';

    setState(() {
      _continuationThreadId = threadId;
      _continuationTaskId = null;
      _continuationDesktopId = desktopId;
      _continuationWorkspaceId = _workspaceIdForPath(desktop, cwd);
      _continuationPromptPreview =
          thread['lastUserMessage']?.toString().isNotEmpty == true
          ? thread['lastUserMessage']?.toString()
          : thread['title']?.toString();
      _selectedDesktopId = desktopId;
      _selectedWorkspaceId = _workspaceIdForPath(desktop, cwd);
      _selectedCodexThreadId = threadId;
      _selectedTab = 1;
    });

    if (cwd.isNotEmpty) {
      _customPathController.text = cwd;
    }
    _focusPromptComposer();
    unawaited(_prefs?.setString(_prefsSelectedDesktopId, desktopId));
    unawaited(_syncActiveDesktopSelection(desktopId));
    _showMessage('Your next prompt will reply inside that Codex thread.');
  }

  Future<void> _openCodexThreadDetail(
    Map<String, dynamic> thread, {
    List<Map<String, dynamic>> fallbackTimeline =
        const <Map<String, dynamic>>[],
  }) async {
    final threadId = thread['id']?.toString() ?? '';
    if (threadId.isEmpty) {
      _showMessage('This Codex thread is missing its identifier.');
      return;
    }

    _setSelectedCodexThread(threadId);

    if (!mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _CodexThreadDetailScreen(
          thread: thread,
          eventStream: _codexThreadEventStream(threadId),
          fallbackTimeline: fallbackTimeline,
          threadReplyController: _threadReplyController,
          threadReplyFocusNode: _threadReplyFocusNode,
          threadReplyMediaAttachments: _threadReplyMediaAttachments,
          isUploadingReplyMedia: _isUploadingReplyMedia,
          onReplyToThread: _replyToCodexThread,
          onSubmitReply: _submitCodexThreadReply,
          onOpenOnDesktop: _openCodexThreadOnDesktop,
          onOpenTerminal: _openThreadTerminal,
          onClearThread: _clearCodexThread,
          onPickReplyImage: () =>
              _pickAndUploadPromptMedia(video: false, forReply: true),
          onPickReplyVideo: () =>
              _pickAndUploadPromptMedia(video: true, forReply: true),
          onRemoveReplyAttachment: (attachmentId) =>
              _removePromptMediaAttachment(attachmentId, forReply: true),
        ),
      ),
    );
  }

  String _codexReplyTargetText(Map<String, dynamic> thread) {
    final lastUserMessage = thread['lastUserMessage']?.toString().trim() ?? '';
    if (lastUserMessage.isNotEmpty) {
      return lastUserMessage;
    }
    final lastAssistantMessage =
        thread['lastAssistantMessage']?.toString().trim() ?? '';
    if (lastAssistantMessage.isNotEmpty) {
      return lastAssistantMessage;
    }
    final title = thread['title']?.toString().trim() ?? '';
    if (title.isNotEmpty) {
      return title;
    }
    return thread['id']?.toString() ?? '';
  }

  Future<void> _submitCodexThreadReply(Map<String, dynamic> thread) async {
    final threadId = thread['id']?.toString() ?? '';
    final desktopId = thread['desktopDeviceId']?.toString() ?? '';
    final prompt = _threadReplyController.text.trim();
    if (threadId.isEmpty || desktopId.isEmpty) {
      _showMessage(
        'This Codex thread is missing its desktop routing information.',
      );
      return;
    }
    if (prompt.isEmpty) {
      _showMessage('Write a reply first.');
      _focusThreadReplyComposer();
      return;
    }
    if (_isUploadingReplyMedia) {
      _showMessage('DeskPilot is still uploading your reply media.');
      return;
    }

    Map<String, dynamic>? desktop;
    for (final entry in _knownDesktops) {
      if (entry['id']?.toString() == desktopId) {
        desktop = entry;
        break;
      }
    }
    if (desktop == null) {
      _showMessage(
        'The desktop for this Codex thread is not online right now.',
      );
      return;
    }

    final workspaces = (desktop['workspaces'] as List<dynamic>? ?? const [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();
    final cwd = thread['cwd']?.toString() ?? '';
    final workspaceId = _workspaceIdForPath(desktop, cwd);
    final workspace = workspaceId == null
        ? null
        : workspaces.firstWhere(
            (entry) => entry['id']?.toString() == workspaceId,
            orElse: () => <String, dynamic>{},
          );
    final workspacePath = cwd.isNotEmpty
        ? cwd
        : workspace?['path']?.toString() ?? '';
    if (workspacePath.isEmpty) {
      _showMessage(
        'This thread does not have a workspace path to resume from.',
      );
      return;
    }

    try {
      await _queueDesktopTask(
        desktopId: desktopId,
        prompt: prompt,
        agentRuntimeId: 'codex',
        workspaceId: workspace?['id']?.toString(),
        workspaceName:
            workspace?['name']?.toString() ??
            (cwd.isNotEmpty ? 'Thread workspace' : 'Workspace'),
        workspacePath: workspacePath,
        sandboxMode: _selectedSandbox,
        resumeSessionId: threadId,
        resumeSessionRuntimeId: 'codex',
        resumeThreadId: threadId,
        replyToPrompt: _codexReplyTargetText(thread),
        attachments: _threadReplyMediaAttachments,
      );
      _threadReplyController.clear();
      _clearPromptMedia(forReply: true);
      _showMessage('Reply queued on the desktop.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not queue that thread reply.',
      );
    }
  }

  Future<void> _openTaskOnDesktop(Map<String, dynamic> task) async {
    final desktopId = task['desktopDeviceId']?.toString() ?? _selectedDesktopId;
    final workspacePath = task['workspacePath']?.toString() ?? '';
    if (desktopId == null || desktopId.isEmpty) {
      _showMessage('This task is not attached to a desktop yet.');
      return;
    }
    if (workspacePath.isEmpty) {
      _showMessage(
        'This task does not have a workspace path to open on the desktop.',
      );
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'taskId': task['id']?.toString(),
        'workspacePath': workspacePath,
        'type': 'reveal_task_context',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to open this task context.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ??
            'DeskPilot could not ask the desktop to open this task.',
      );
    }
  }

  Future<void> _openCodexThreadOnDesktop(Map<String, dynamic> thread) async {
    final desktopId = thread['desktopDeviceId']?.toString() ?? '';
    final workspacePath = thread['cwd']?.toString() ?? '';
    final threadId = thread['id']?.toString() ?? '';
    if (desktopId.isEmpty || workspacePath.isEmpty) {
      _showMessage('This Codex thread does not have a desktop path to open.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'taskId': threadId,
        'workspacePath': workspacePath,
        'type': 'reveal_task_context',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to open that Codex thread folder.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ??
            'DeskPilot could not ask the desktop to open that thread.',
      );
    }
  }

  Future<void> _openThreadTerminal(Map<String, dynamic> thread) async {
    final threadId = thread['id']?.toString() ?? '';
    final desktopId = thread['desktopDeviceId']?.toString() ?? '';
    final workspacePath = thread['cwd']?.toString() ?? '';
    final threadTitle = thread['title']?.toString().trim().isNotEmpty == true
        ? thread['title']?.toString().trim() ?? 'Codex thread'
        : 'Codex thread';
    if (desktopId.isEmpty || workspacePath.isEmpty) {
      _showMessage('This Codex thread is missing its terminal workspace path.');
      return;
    }

    final desktop = _knownDesktops.firstWhere(
      (entry) => entry['id']?.toString() == desktopId,
      orElse: () => <String, dynamic>{},
    );
    if (desktop.isEmpty) {
      _showMessage(
        'The desktop for this Codex thread is not online right now.',
      );
      return;
    }

    final workspaces = (desktop['workspaces'] as List<dynamic>? ?? const [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();
    final workspace = workspaces.firstWhere(
      (entry) => entry['path']?.toString() == workspacePath,
      orElse: () => <String, dynamic>{},
    );
    final terminalId = _uuid.v4();

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'type': 'start_terminal_session',
        'terminalId': terminalId,
        if (threadId.isNotEmpty) 'threadId': threadId,
        'threadTitle': threadTitle,
        'title': '$threadTitle terminal',
        'workspacePath': workspacePath,
        'workspaceName': workspace['name']?.toString().isNotEmpty == true
            ? workspace['name']?.toString()
            : 'Thread workspace',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });

      if (!mounted) {
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => _TerminalSessionScreen(
            terminalId: terminalId,
            threadTitle: threadTitle,
            workspacePath: workspacePath,
            sessionStream: _terminalSessionStream(terminalId),
            onSendInput: _sendTerminalInput,
            onStopSession: _stopTerminalSession,
          ),
        ),
      );
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not open a terminal for that thread.',
      );
    }
  }

  Future<void> _openTaskTerminal(Map<String, dynamic> task) async {
    final desktopId = task['desktopDeviceId']?.toString() ?? '';
    final workspacePath = task['workspacePath']?.toString() ?? '';
    if (desktopId.isEmpty || workspacePath.isEmpty) {
      _showMessage('This task does not have a workspace for a terminal.');
      return;
    }

    final threadId = task['threadId']?.toString() ?? '';
    await _openThreadTerminal({
      'id': threadId,
      'desktopDeviceId': desktopId,
      'cwd': workspacePath,
      'title': task['replyToPrompt']?.toString().isNotEmpty == true
          ? task['replyToPrompt']?.toString()
          : task['prompt']?.toString() ?? 'Codex thread',
    });
  }

  Future<void> _openTaskThread(Map<String, dynamic> task) async {
    final threadId = task['threadId']?.toString() ?? '';
    if (threadId.isEmpty) {
      _showMessage('This task does not have a linked Codex thread yet.');
      return;
    }

    final thread = await _waitForCodexThread(threadId);
    final logs = (task['logs'] as List<dynamic>? ?? const [])
        .map((entry) => entry.toString())
        .where((line) => line.trim().isNotEmpty)
        .join('\n');
    final taskTimeline = _taskConversationTimeline(task);
    final logTimeline = _taskLogFallbackTimeline(
      logs,
      status: task['status']?.toString() ?? 'queued',
    );
    final fallbackTimeline = taskTimeline.isNotEmpty
        ? taskTimeline
        : logTimeline;
    if (thread == null) {
      _showMessage(
        'DeskPilot is still syncing that Codex thread, so it opened the live shell first.',
      );
      await _openCodexThreadDetail(
        _taskBackedCodexThreadShell(task),
        fallbackTimeline: fallbackTimeline,
      );
      return;
    }

    await _openCodexThreadDetail(thread, fallbackTimeline: fallbackTimeline);
  }

  Future<void> _openTaskAttachments(Map<String, dynamic> task) async {
    final desktopId = task['desktopDeviceId']?.toString() ?? '';
    final desktop = _desktopForId(desktopId);
    if (desktop == null || desktop.isEmpty) {
      _showMessage('The desktop for this task is not online right now.');
      return;
    }

    if (!mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _TaskAttachmentsScreen(
          task: task,
          desktopStream: _desktopDocumentStream(desktopId),
          emulatorSessionsStream: _emulatorSessionStream(desktopId),
          emulatorTextController: _emulatorTextController,
          onStartDesktopStream: () => _startDesktopLiveStream(desktop),
          onRefreshDesktopStream: () => _refreshDesktopLiveStream(desktop),
          onStopDesktopStream: () => _stopDesktopLiveStream(desktop),
          onRefreshTargets: () => _refreshEmulatorTargets(desktop),
          onStartSession: (target) => _requestEmulatorSession(desktop, target),
          onStopSession: _stopEmulatorSession,
          onOpenSession: (session) =>
              _openEmulatorSessionScreen(desktop: desktop, session: session),
          onSendControl: _sendEmulatorCommand,
        ),
      ),
    );
  }

  Future<void> _openDesktopTools(Map<String, dynamic>? desktop) async {
    if (desktop == null || desktop.isEmpty) {
      _showMessage('Choose a desktop first.');
      return;
    }

    if (!mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _DesktopToolsScreen(
          desktop: desktop,
          ownerUid: widget.user.uid,
          desktopId: desktop['id']?.toString() ?? '',
          selectedSandbox: _selectedSandbox,
          selectedWorkspaceId: _selectedWorkspaceId,
          appSearchController: _appSearchController,
          customPathController: _customPathController,
          socketPortController: _socketPortController,
          onSandboxChanged: (value) => setState(() => _selectedSandbox = value),
          onWorkspaceChanged: (value) =>
              setState(() => _selectedWorkspaceId = value),
          onLaunchApplication: (appName, appPath) => _launchDesktopApplication(
            desktop,
            appName: appName,
            appPath: appPath,
          ),
          onOpenWorkspaceInApplication:
              (
                applicationId,
                appName,
                appPath,
                workspacePath,
              ) => _openWorkspaceInDesktopApplication(
                desktop,
                applicationId: applicationId,
                appName: appName,
                appPath: appPath,
                workspacePath: workspacePath,
              ),
          onRefreshApplications: () => _refreshInstalledApplications(desktop),
          onOpenSocket: () => _requestDevServerSocket(desktop),
          onCloseSocket: _closeDevServerSocket,
          onCopySocketUrl: _copySocketUrl,
        ),
      ),
    );
  }

  Future<void> _openTaskDetail(Map<String, dynamic> task) async {
    final taskId = task['id']?.toString() ?? '';
    if (taskId.isEmpty || !mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _TaskDetailScreen(
          initialTask: task,
          taskStream: _taskDocumentStream(taskId),
          linkedThread: _codexThreadForId(task['threadId']?.toString()),
          threadEventStreamBuilder: _codexThreadEventStream,
          onOpenThread: _openTaskThread,
          onReply: _continueTask,
          onSubmitInlineReply: _submitTaskConversationReply,
          onOpenTerminal: _openTaskTerminal,
          onOpenOnDesktop: _openTaskOnDesktop,
          onOpenAttachments: _openTaskAttachments,
          onApproveTask: _approveTask,
          onDenyTask: _denyTask,
          onCancelTask: _cancelTask,
          onDeleteTask: _deleteTask,
        ),
      ),
    );
  }

  Future<void> _sendTerminalInput({
    required String desktopId,
    required String terminalId,
    required String input,
  }) async {
    final trimmed = input.trimRight();
    if (trimmed.isEmpty) {
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'type': 'terminal_input',
        'terminalId': terminalId,
        'input': trimmed,
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not send that terminal input.',
      );
    }
  }

  Future<void> _stopTerminalSession(Map<String, dynamic> session) async {
    final terminalId = session['id']?.toString() ?? '';
    final desktopId = session['desktopDeviceId']?.toString() ?? '';
    if (terminalId.isEmpty || desktopId.isEmpty) {
      _showMessage('This terminal session is missing routing information.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'type': 'stop_terminal_session',
        'terminalId': terminalId,
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to stop that terminal session.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not stop that terminal session.',
      );
    }
  }

  Future<void> _cancelTask(Map<String, dynamic> task) async {
    final status = task['status']?.toString() ?? '';
    if (!{'queued', 'running', 'waiting_approval'}.contains(status)) {
      _showMessage('This task can no longer be cancelled.');
      return;
    }

    final desktopId = task['desktopDeviceId']?.toString() ?? _selectedDesktopId;
    if (desktopId == null || desktopId.isEmpty) {
      _showMessage('This task is not attached to a desktop yet.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'taskId': task['id']?.toString(),
        'type': 'cancel_task',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to stop this task.');
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not stop this task.');
    }
  }

  Future<void> _approveTask(Map<String, dynamic> task) async {
    final taskId = task['id']?.toString() ?? '';
    if (taskId.isEmpty || task['status']?.toString() != 'waiting_approval') {
      _showMessage('This task is not waiting for approval anymore.');
      return;
    }

    try {
      await _db.collection('desktopTasks').doc(taskId).update({
        'status': 'queued',
        'approvalReason': FieldValue.delete(),
        'error': FieldValue.delete(),
        'approvedAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Approved. DeskPilot will resume this task on the desktop.');
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not approve this task.');
    }
  }

  Future<void> _denyTask(Map<String, dynamic> task) async {
    final taskId = task['id']?.toString() ?? '';
    if (taskId.isEmpty || task['status']?.toString() != 'waiting_approval') {
      _showMessage('This task is not waiting for approval anymore.');
      return;
    }

    try {
      await _db.collection('desktopTasks').doc(taskId).update({
        'status': 'failed',
        'approvalReason': FieldValue.delete(),
        'error': 'Denied from DeskPilot controller.',
        'deniedAt': FieldValue.serverTimestamp(),
        'completedAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Denied. That task will not run on the desktop.');
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not deny this task.');
    }
  }

  void _continueTask(Map<String, dynamic> task) {
    final sessionId = _taskSessionId(task);
    final sessionRuntimeId = _taskSessionRuntimeId(task);
    final threadId = task['threadId']?.toString() ?? '';
    final desktopId = task['desktopDeviceId']?.toString() ?? '';
    if (desktopId.isEmpty) {
      _showMessage('This task is missing its desktop target.');
      return;
    }
    if (sessionId.isEmpty && !_taskCanQueueReply(task)) {
      _showMessage('This task can no longer accept a queued reply.');
      return;
    }

    setState(() {
      _continuationSessionId = sessionId.isNotEmpty ? sessionId : null;
      _continuationSessionRuntimeId =
          sessionRuntimeId.isNotEmpty ? sessionRuntimeId : null;
      _continuationThreadId = threadId.isNotEmpty ? threadId : null;
      _continuationTaskId = task['id']?.toString();
      _continuationDesktopId = desktopId;
      _continuationWorkspaceId = task['workspaceId']?.toString();
      _continuationPromptPreview =
          task['replyToPrompt']?.toString().isNotEmpty == true
          ? task['replyToPrompt']?.toString()
          : task['prompt']?.toString();
      _selectedDesktopId = desktopId;
      _selectedWorkspaceId = task['workspaceId']?.toString();
      _selectedTab = 1;
    });
    _focusPromptComposer();
    unawaited(_prefs?.setString(_prefsSelectedDesktopId, desktopId));
    unawaited(_syncActiveDesktopSelection(desktopId));
    _showMessage(
      sessionId.isNotEmpty
          ? 'Your next prompt will reply to this task.'
          : 'Your next prompt is queued behind this run and will attach once the session is ready.',
    );
  }

  Future<void> _submitTaskConversationReply(
    Map<String, dynamic> task,
    String prompt,
  ) async {
    final trimmedPrompt = prompt.trim();
    final sessionId = _taskSessionId(task);
    final sessionRuntimeId = _taskSessionRuntimeId(task);
    final threadId = task['threadId']?.toString() ?? '';
    final desktopId = task['desktopDeviceId']?.toString() ?? '';
    final workspacePath = task['workspacePath']?.toString() ?? '';

    if (desktopId.isEmpty) {
      _showMessage('This run is missing its desktop target.');
      return;
    }
    if (sessionId.isEmpty && !_taskCanQueueReply(task)) {
      _showMessage('DeskPilot can no longer queue a reply for this run.');
      return;
    }
    if (trimmedPrompt.isEmpty) {
      _showMessage('Write a reply first.');
      return;
    }
    if (workspacePath.isEmpty) {
      _showMessage('This run does not have a workspace path to continue from.');
      return;
    }

    final replyTarget =
        task['finalMessage']?.toString().trim().isNotEmpty == true
        ? task['finalMessage']?.toString().trim() ?? ''
        : task['replyToPrompt']?.toString().trim().isNotEmpty == true
        ? task['replyToPrompt']?.toString().trim() ?? ''
        : task['prompt']?.toString().trim() ?? '';

    try {
      await _queueDesktopTask(
        desktopId: desktopId,
        prompt: trimmedPrompt,
        agentRuntimeId: sessionRuntimeId,
        workspaceId: task['workspaceId']?.toString(),
        workspaceName:
            task['workspaceName']?.toString().trim().isNotEmpty == true
            ? task['workspaceName']?.toString()
            : 'Workspace',
        workspacePath: workspacePath,
        sandboxMode: _selectedSandbox,
        resumeSessionId: sessionId.isNotEmpty ? sessionId : null,
        resumeSessionRuntimeId:
            sessionRuntimeId.isNotEmpty ? sessionRuntimeId : null,
        resumeThreadId: threadId.isNotEmpty ? threadId : null,
        continuedFromTaskId: task['id']?.toString(),
        replyToPrompt: replyTarget,
      );
      _showMessage(
        sessionId.isNotEmpty
            ? 'Reply sent to the desktop.'
            : 'DeskPilot queued this follow-up and will attach it once the current run finishes syncing.',
      );
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not queue that reply.');
    }
  }

  void _clearContinuation() {
    setState(() {
      _resetContinuationState();
    });
  }

  Future<void> _deleteTask(Map<String, dynamic> task) async {
    final taskId = task['id']?.toString();
    final status = task['status']?.toString() ?? '';
    if (taskId == null || taskId.isEmpty) {
      return;
    }
    if ({'queued', 'running', 'waiting_approval'}.contains(status)) {
      _showMessage('Stop or finish this task before deleting it.');
      return;
    }

    try {
      await _db.collection('desktopTasks').doc(taskId).delete();
      if (_continuationTaskId == taskId) {
        _clearContinuation();
      }
      _showMessage('Deleted that task from your history.');
    } on FirebaseException catch (error) {
      _showMessage(error.message ?? 'DeskPilot could not delete this task.');
    }
  }

  Future<void> _requestEmulatorSession(
    Map<String, dynamic>? desktop,
    Map<String, dynamic> target,
  ) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'start_emulator_session',
        'platform': target['platform']?.toString(),
        'targetId': target['id']?.toString(),
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to start streaming that emulator.');
      if (mounted) {
        await _openEmulatorSessionScreen(desktop: desktop, target: target);
      }
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not start the emulator stream.',
      );
    }
  }

  Future<void> _openEmulatorSessionScreen({
    required Map<String, dynamic> desktop,
    Map<String, dynamic>? target,
    Map<String, dynamic>? session,
  }) async {
    final desktopId = desktop['id']?.toString();
    if (desktopId == null || desktopId.isEmpty || !mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => _EmulatorSessionScreen(
          ownerUid: widget.user.uid,
          desktopId: desktopId,
          desktopName: desktop['name']?.toString() ?? 'Desktop',
          initialTarget: target,
          initialSession: session,
          emulatorTextController: _emulatorTextController,
          onStopSession: _stopEmulatorSession,
          onSendControl: _sendEmulatorCommand,
        ),
      ),
    );
  }

  Future<void> _startDesktopLiveStream(Map<String, dynamic>? desktop) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'start_desktop_stream',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to start live preview.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not start the desktop preview.',
      );
    }
  }

  Future<void> _refreshDesktopLiveStream(Map<String, dynamic>? desktop) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'refresh_desktop_stream',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to refresh the live preview.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not refresh the desktop preview.',
      );
    }
  }

  Future<void> _stopDesktopLiveStream(Map<String, dynamic>? desktop) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'stop_desktop_stream',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to stop live preview.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not stop the desktop preview.',
      );
    }
  }

  Future<void> _stopEmulatorSession(Map<String, dynamic> session) async {
    final desktopId =
        session['desktopDeviceId']?.toString() ?? _selectedDesktopId;
    final sessionId = session['id']?.toString();
    if (desktopId == null ||
        desktopId.isEmpty ||
        sessionId == null ||
        sessionId.isEmpty) {
      _showMessage('This emulator session is missing routing information.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'type': 'stop_emulator_session',
        'sessionId': sessionId,
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to stop this emulator stream.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not stop the emulator stream.',
      );
    }
  }

  Future<void> _sendEmulatorCommand({
    String? desktopId,
    required String sessionId,
    required String controlType,
    double? x,
    double? y,
    String? key,
    String? text,
  }) async {
    final effectiveDesktopId = desktopId ?? _selectedDesktopId;
    if (effectiveDesktopId == null || effectiveDesktopId.isEmpty) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      final payload = <String, dynamic>{
        'ownerUid': widget.user.uid,
        'desktopDeviceId': effectiveDesktopId,
        'mobileInstallationId': _installationId,
        'type': 'emulator_control',
        'sessionId': sessionId,
        'controlType': controlType,
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      };
      if (x != null) {
        payload['x'] = x;
      }
      if (y != null) {
        payload['y'] = y;
      }
      if (key != null) {
        payload['key'] = key;
      }
      if (text != null && text.isNotEmpty) {
        payload['text'] = text;
      }
      await _db.collection('desktopCommands').add(payload);
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not send that emulator command.',
      );
    }
  }

  Future<void> _refreshEmulatorTargets(Map<String, dynamic>? desktop) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'refresh_emulator_targets',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to refresh emulator availability.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not refresh emulator targets.',
      );
    }
  }

  Future<void> _requestDevServerSocket(Map<String, dynamic>? desktop) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    final port = int.tryParse(_socketPortController.text.trim());
    if (port == null || port < 1 || port > 65535) {
      _showMessage('Enter a valid local port.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'open_dev_server_socket',
        'port': port,
        'host': '127.0.0.1',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to open a dev server socket.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not open the dev server socket.',
      );
    }
  }

  Future<void> _closeDevServerSocket(Map<String, dynamic> socket) async {
    final desktopId =
        socket['desktopDeviceId']?.toString() ?? _selectedDesktopId;
    final socketId = socket['id']?.toString();
    if (desktopId == null ||
        desktopId.isEmpty ||
        socketId == null ||
        socketId.isEmpty) {
      _showMessage('This socket is missing its desktop routing information.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktopId,
        'mobileInstallationId': _installationId,
        'type': 'close_dev_server_socket',
        'socketId': socketId,
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to close this dev server socket.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not close the dev server socket.',
      );
    }
  }

  Future<void> _copySocketUrl(String url) async {
    await Clipboard.setData(ClipboardData(text: url));
    _showMessage('Copied the socket URL.');
  }

  Future<void> _launchDesktopApplication(
    Map<String, dynamic>? desktop, {
    required String appName,
    String? appPath,
  }) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    final trimmedName = appName.trim();
    if (trimmedName.isEmpty) {
      _showMessage('Choose or type an application name first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'launch_application',
        'appName': trimmedName,
        'appPath': appPath?.trim(),
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to open $trimmedName.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not open that desktop application.',
      );
    }
  }

  Future<void> _openWorkspaceInDesktopApplication(
    Map<String, dynamic>? desktop, {
    required String applicationId,
    required String appName,
    required String workspacePath,
    String? appPath,
  }) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    if (applicationId.trim().isEmpty || workspacePath.trim().isEmpty) {
      _showMessage('Choose both an editor and a workspace first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'open_workspace_in_application',
        'applicationId': applicationId.trim(),
        'appName': appName.trim(),
        'appPath': appPath?.trim(),
        'workspacePath': workspacePath.trim(),
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to open $appName in that workspace.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ??
            'DeskPilot could not open that workspace in the selected editor.',
      );
    }
  }

  Future<void> _refreshInstalledApplications(
    Map<String, dynamic>? desktop,
  ) async {
    if (desktop == null) {
      _showMessage('Choose a desktop first.');
      return;
    }

    try {
      await _db.collection('desktopCommands').add({
        'ownerUid': widget.user.uid,
        'desktopDeviceId': desktop['id']?.toString(),
        'mobileInstallationId': _installationId,
        'type': 'refresh_installed_applications',
        'status': 'queued',
        'createdAt': FieldValue.serverTimestamp(),
        'updatedAt': FieldValue.serverTimestamp(),
      });
      _showMessage('Asked your desktop to refresh its application list.');
    } on FirebaseException catch (error) {
      _showMessage(
        error.message ?? 'DeskPilot could not refresh the desktop app list.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isBooting) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: _userDocumentStream(),
      builder: (context, userSnapshot) {
        final userData = userSnapshot.data?.data() ?? const <String, dynamic>{};
        final syncedActiveDesktopId = userData['activeDesktopId']?.toString();
        if (syncedActiveDesktopId != null && syncedActiveDesktopId.isNotEmpty) {
          _accountActiveDesktopId = syncedActiveDesktopId;
          if (_pendingAccountActiveDesktopId == syncedActiveDesktopId) {
            _pendingAccountActiveDesktopId = null;
          }
        }

        return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: _desktopStream(),
          builder: (context, desktopSnapshot) {
            final desktops = _normalizedDesktops(
              desktopSnapshot.data?.docs
                      .map((doc) => {'id': doc.id, ...doc.data()})
                      .toList() ??
                  const <Map<String, dynamic>>[],
            );
            _knownDesktops = desktops;

            final preferredDesktop = _preferredDesktop(desktops);
            final preferredDesktopId = preferredDesktop?['id']?.toString();
            if (preferredDesktopId != null &&
                preferredDesktopId != _selectedDesktopId) {
              _selectedDesktopId = preferredDesktopId;
              WidgetsBinding.instance.addPostFrameCallback((_) {
                unawaited(
                  _prefs?.setString(
                    _prefsSelectedDesktopId,
                    preferredDesktopId,
                  ),
                );
              });
            }
            if (preferredDesktopId != null &&
                preferredDesktopId.isNotEmpty &&
                preferredDesktopId != _accountActiveDesktopId &&
                preferredDesktopId != _pendingAccountActiveDesktopId) {
              WidgetsBinding.instance.addPostFrameCallback((_) {
                unawaited(_syncActiveDesktopSelection(preferredDesktopId));
              });
            }

            final selectedDesktop = preferredDesktop ?? <String, dynamic>{};
            final activeDesktop = selectedDesktop.isEmpty
                ? null
                : selectedDesktop;
            final desktopConnected =
                activeDesktop != null && _isDesktopOnline(activeDesktop);

            return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: _taskStream(activeDesktop?['id']?.toString()),
              builder: (context, taskSnapshot) {
                final tasks =
                    taskSnapshot.data?.docs
                        .map((doc) => {'id': doc.id, ...doc.data()})
                        .toList() ??
                    const <Map<String, dynamic>>[];
                _maybeSurfaceTaskUpdate(tasks);
                return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                  stream: _emulatorSessionStream(
                    activeDesktop?['id']?.toString(),
                  ),
                  builder: (context, emulatorSnapshot) {
                    final emulatorSessions =
                        emulatorSnapshot.data?.docs
                            .map((doc) => {'id': doc.id, ...doc.data()})
                            .toList() ??
                        const <Map<String, dynamic>>[];
                    emulatorSessions.sort((a, b) {
                      final aTime = a['updatedAt'] is Timestamp
                          ? (a['updatedAt'] as Timestamp)
                                .toDate()
                                .millisecondsSinceEpoch
                          : 0;
                      final bTime = b['updatedAt'] is Timestamp
                          ? (b['updatedAt'] as Timestamp)
                                .toDate()
                                .millisecondsSinceEpoch
                          : 0;
                      return bTime.compareTo(aTime);
                    });
                    return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                      stream: _codexThreadStream(
                        activeDesktop?['id']?.toString(),
                      ),
                      builder: (context, codexThreadSnapshot) {
                        final allCodexThreads =
                            codexThreadSnapshot.data?.docs
                                .map((doc) => {'id': doc.id, ...doc.data()})
                                .toList() ??
                            const <Map<String, dynamic>>[];
                        _knownCodexThreads = allCodexThreads;
                        final codexThreads = _visibleCodexThreads(
                          allCodexThreads,
                        );
                        _syncContinuationWithThreadSnapshot(
                          activeDesktopId: activeDesktop?['id']?.toString(),
                          allThreads: allCodexThreads,
                        );
                        final preferredCodexThread = _preferredCodexThread(
                          codexThreads,
                        );
                        final preferredCodexThreadId =
                            preferredCodexThread?['id']?.toString();
                        if (preferredCodexThreadId != null &&
                            preferredCodexThreadId != _selectedCodexThreadId) {
                          _selectedCodexThreadId = preferredCodexThreadId;
                        } else if (preferredCodexThreadId == null &&
                            _selectedCodexThreadId != null) {
                          _selectedCodexThreadId = null;
                        }

                        final selectedTask = tasks.isNotEmpty
                            ? tasks.first
                            : null;
                        final runningTasks = tasks
                            .where(_taskCountsAsRunning)
                            .toList(growable: false);

                        final currentView = switch (_selectedTab) {
                          1 => _ConsoleTab(
                            email: widget.user.email ?? 'Signed in',
                            desktop: activeDesktop,
                            desktopConnected: desktopConnected,
                            desktops: desktops,
                            statusBanner: _statusBanner,
                            selectedDesktopId: _selectedDesktopId,
                            promptController: _promptController,
                            promptFocusNode: _promptFocusNode,
                            tasks: tasks,
                            isSubmitting: _isSubmittingTask,
                            isUploadingMedia: _isUploadingPromptMedia,
                            isListening: _isListening,
                            agentRuntimes: _desktopAgentRuntimes(
                              activeDesktop,
                              taskExecutionOnly: true,
                            ),
                            selectedAgentRuntimeId: _effectiveAgentRuntimeId(
                              activeDesktop,
                              requiresCodex: _continuationThreadId != null,
                            ),
                            continuationThreadId: _continuationThreadId,
                            continuationPromptPreview:
                                _continuationPromptPreview,
                            promptMediaAttachments: _promptMediaAttachments,
                            onSelectedDesktop: _setSelectedDesktop,
                            onOpenThreads: () =>
                                setState(() => _selectedTab = 0),
                            onOpenRunning: () =>
                                setState(() => _selectedTab = 2),
                            onOpenLive: () => setState(() => _selectedTab = 3),
                            onOpenTools: () => _openDesktopTools(activeDesktop),
                            onSubmit: () => _submitTask(activeDesktop),
                            onVoicePressed: _toggleVoiceInput,
                            onAgentRuntimeChanged: (value) {
                              setState(() => _selectedAgentRuntimeId = value);
                              unawaited(
                                _prefs?.setString(
                                  _prefsSelectedAgentRuntimeId,
                                  value ?? '',
                                ),
                              );
                            },
                            onPickPromptImage: () => _pickAndUploadPromptMedia(
                              video: false,
                              forReply: false,
                            ),
                            onPickPromptVideo: () => _pickAndUploadPromptMedia(
                              video: true,
                              forReply: false,
                            ),
                            onRemovePromptAttachment: (attachmentId) =>
                                _removePromptMediaAttachment(
                                  attachmentId,
                                  forReply: false,
                                ),
                            onOpenOnDesktop: _openTaskOnDesktop,
                            onOpenTerminal: _openTaskTerminal,
                            onOpenDetails: _openTaskDetail,
                            onApproveTask: _approveTask,
                            onDenyTask: _denyTask,
                            onCancelTask: _cancelTask,
                            onContinueTask: _continueTask,
                            onDeleteTask: _deleteTask,
                            onClearContinuation: _clearContinuation,
                          ),
                          2 => _RunningTab(
                            desktop: activeDesktop,
                            codexProcesses:
                                (activeDesktop?['runningCodexProcesses']
                                            as List<dynamic>? ??
                                        const [])
                                    .whereType<Map>()
                                    .map(
                                      (entry) => entry.cast<String, dynamic>(),
                                    )
                                    .toList(),
                            tasks: runningTasks,
                            onOpenDetails: _openTaskDetail,
                            onOpenOnDesktop: _openTaskOnDesktop,
                            onOpenTerminal: _openTaskTerminal,
                            onApproveTask: _approveTask,
                            onDenyTask: _denyTask,
                            onCancelTask: _cancelTask,
                            onContinueTask: _continueTask,
                            onDeleteTask: _deleteTask,
                          ),
                          3 => _EmulatorsTab(
                            desktop: activeDesktop,
                            desktopLiveStream:
                                (activeDesktop?['desktopLiveStream'] as Map?)
                                    ?.cast<String, dynamic>(),
                            emulatorTargets:
                                (activeDesktop?['emulatorTargets']
                                            as List<dynamic>? ??
                                        const [])
                                    .whereType<Map>()
                                    .map(
                                      (entry) => entry.cast<String, dynamic>(),
                                    )
                                    .toList(),
                            emulatorSessions: emulatorSessions,
                            emulatorTextController: _emulatorTextController,
                            onStartDesktopStream: () =>
                                _startDesktopLiveStream(activeDesktop),
                            onRefreshDesktopStream: () =>
                                _refreshDesktopLiveStream(activeDesktop),
                            onStopDesktopStream: () =>
                                _stopDesktopLiveStream(activeDesktop),
                            onRefreshTargets: () =>
                                _refreshEmulatorTargets(activeDesktop),
                            onStartSession: (target) =>
                                _requestEmulatorSession(activeDesktop, target),
                            onStopSession: _stopEmulatorSession,
                            onOpenSession: (session) =>
                                _openEmulatorSessionScreen(
                                  desktop: activeDesktop ?? const {},
                                  session: session,
                                ),
                            onSendControl: _sendEmulatorCommand,
                          ),
                          4 => _SettingsTab(
                            notificationsEnabled: _notificationsEnabled,
                            notificationsSupported: _supportsPushNotifications,
                            biometricLockEnabled: widget.biometricLockEnabled,
                            installationId: _installationId,
                            pairScannerSupported: _supportsQrPairScanner,
                            clearedThreadCount:
                                allCodexThreads.length - codexThreads.length,
                            onNotificationsChanged: _toggleNotifications,
                            onBiometricChanged: widget.onBiometricLockChanged,
                            onPairPressed: _pairDesktopFromQr,
                            onRestoreClearedThreads: _restoreClearedThreads,
                          ),
                          _ => _CodexThreadsTab(
                            desktop: activeDesktop,
                            selectedThreadId: _selectedCodexThreadId,
                            threads: codexThreads,
                            onOpenThread: _openCodexThreadDetail,
                            onReplyToThread: _replyToCodexThread,
                            onClearThread: _clearCodexThread,
                          ),
                        };

                        final keyboardInset = MediaQuery.viewInsetsOf(
                          context,
                        ).bottom;
                        final keyboardVisible = keyboardInset > 0;

                        return Scaffold(
                          resizeToAvoidBottomInset: true,
                          appBar: AppBar(
                            title: Text(
                              _selectedTab == 0
                                  ? 'Chats'
                                  : _selectedTab == 1
                                  ? 'New chat'
                                  : _selectedTab == 2
                                  ? 'Running'
                                  : _selectedTab == 3
                                  ? 'Live'
                                  : 'Settings',
                            ),
                            actions: [
                              if (activeDesktop != null)
                                Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: Center(
                                    child: _TagChip(
                                      label: desktopConnected
                                          ? 'online'
                                          : 'offline',
                                    ),
                                  ),
                                ),
                              if (selectedTask != null && _selectedTab == 1)
                                Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: Center(
                                    child: _TagChip(
                                      label:
                                          selectedTask['status']?.toString() ??
                                          'queued',
                                    ),
                                  ),
                                ),
                              if (keyboardVisible)
                                IconButton(
                                  onPressed: _dismissKeyboard,
                                  icon: const Icon(Icons.keyboard_hide_rounded),
                                  tooltip: 'Hide keyboard',
                                ),
                              IconButton(
                                onPressed: () =>
                                    FirebaseAuth.instance.signOut(),
                                icon: const Icon(Icons.logout_rounded),
                                tooltip: 'Sign out',
                              ),
                            ],
                          ),
                          bottomNavigationBar: keyboardVisible
                              ? null
                              : NavigationBar(
                                  selectedIndex: _selectedTab,
                                  onDestinationSelected: (index) {
                                    _dismissKeyboard();
                                    setState(() => _selectedTab = index);
                                    if (index == 1) {
                                      _focusPromptComposer();
                                    }
                                  },
                                  destinations: const [
                                    NavigationDestination(
                                      icon: Icon(Icons.forum_rounded),
                                      label: 'Chats',
                                    ),
                                    NavigationDestination(
                                      icon: Icon(Icons.edit_note_rounded),
                                      label: 'New',
                                    ),
                                    NavigationDestination(
                                      icon: Icon(Icons.run_circle_outlined),
                                      label: 'Running',
                                    ),
                                    NavigationDestination(
                                      icon: Icon(Icons.desktop_windows_rounded),
                                      label: 'Live',
                                    ),
                                    NavigationDestination(
                                      icon: Icon(Icons.settings_rounded),
                                      label: 'Settings',
                                    ),
                                  ],
                                ),
                          body: SafeArea(child: currentView),
                        );
                      },
                    );
                  },
                );
              },
            );
          },
        );
      },
    );
  }
}

class _CodexThreadsTab extends StatelessWidget {
  const _CodexThreadsTab({
    required this.desktop,
    required this.selectedThreadId,
    required this.threads,
    required this.onOpenThread,
    required this.onReplyToThread,
    required this.onClearThread,
  });

  final Map<String, dynamic>? desktop;
  final String? selectedThreadId;
  final List<Map<String, dynamic>> threads;
  final ValueChanged<Map<String, dynamic>> onOpenThread;
  final ValueChanged<Map<String, dynamic>> onReplyToThread;
  final ValueChanged<Map<String, dynamic>> onClearThread;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final mirror = desktop?['codexMirror'] as Map?;
    final processCount = mirror?['processCount'] is num
        ? (mirror!['processCount'] as num).toInt()
        : 0;
    final lastSyncedAt = mirror?['lastSyncedAt'];
    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Codex chats',
                        style: TextStyle(
                          color: Color(0xFF96E8FF),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        threads.isEmpty
                            ? 'No synced chats yet'
                            : 'All synced conversations',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        selectedThreadId == null
                            ? 'Open a conversation to read the transcript, reply, or jump back into the new prompt screen.'
                            : 'Your current conversation stays highlighted so you can keep working in one place.',
                        style: const TextStyle(
                          color: Color(0xFF9EB1C6),
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    _TagChip(label: '${threads.length}'),
                    if (processCount > 0) ...[
                      const SizedBox(height: 8),
                      _TagChip(label: '$processCount live'),
                    ],
                    if (lastSyncedAt != null) ...[
                      const SizedBox(height: 8),
                      _TagChip(label: _formatRelativeTimestamp(lastSyncedAt)),
                    ],
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (threads.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text(
                'No Codex threads have synced from your computer yet.',
                style: TextStyle(color: Color(0xFF9EB1C6)),
                textAlign: TextAlign.center,
              ),
            ),
          )
        else
          ...threads.map((thread) {
            final isSelected = thread['id']?.toString() == selectedThreadId;
            return Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: _ThreadListItem(
                thread: thread,
                isSelected: isSelected,
                onTap: () => onOpenThread(thread),
                onContinue: () => onReplyToThread(thread),
                onClear: () => onClearThread(thread),
              ),
            );
          }),
      ],
    );
  }
}

class _CodexThreadDetailScreen extends StatelessWidget {
  const _CodexThreadDetailScreen({
    required this.thread,
    required this.eventStream,
    required this.fallbackTimeline,
    required this.threadReplyController,
    required this.threadReplyFocusNode,
    required this.threadReplyMediaAttachments,
    required this.isUploadingReplyMedia,
    required this.onReplyToThread,
    required this.onSubmitReply,
    required this.onOpenOnDesktop,
    required this.onOpenTerminal,
    required this.onClearThread,
    required this.onPickReplyImage,
    required this.onPickReplyVideo,
    required this.onRemoveReplyAttachment,
  });

  final Map<String, dynamic> thread;
  final Stream<QuerySnapshot<Map<String, dynamic>>>? eventStream;
  final List<Map<String, dynamic>> fallbackTimeline;
  final TextEditingController threadReplyController;
  final FocusNode threadReplyFocusNode;
  final List<_PromptMediaAttachment> threadReplyMediaAttachments;
  final bool isUploadingReplyMedia;
  final ValueChanged<Map<String, dynamic>> onReplyToThread;
  final Future<void> Function(Map<String, dynamic> thread) onSubmitReply;
  final ValueChanged<Map<String, dynamic>> onOpenOnDesktop;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;
  final ValueChanged<Map<String, dynamic>> onClearThread;
  final VoidCallback onPickReplyImage;
  final VoidCallback onPickReplyVideo;
  final ValueChanged<String> onRemoveReplyAttachment;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final keyboardVisible = bottomInset > 0;
    final title = thread['title']?.toString().trim().isNotEmpty == true
        ? thread['title']?.toString().trim() ?? 'Codex thread'
        : 'Codex thread';
    final replyTarget =
        thread['lastUserMessage']?.toString().trim().isNotEmpty == true
        ? thread['lastUserMessage']?.toString().trim() ?? ''
        : thread['title']?.toString() ?? '';

    void openReplyScreen() {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => _CodexThreadReplyScreen(
            thread: thread,
            eventStream: eventStream,
            fallbackTimeline: fallbackTimeline,
            threadReplyController: threadReplyController,
            threadReplyFocusNode: threadReplyFocusNode,
            threadReplyMediaAttachments: threadReplyMediaAttachments,
            isUploadingReplyMedia: isUploadingReplyMedia,
            onSubmitReply: onSubmitReply,
            onPickReplyImage: onPickReplyImage,
            onPickReplyVideo: onPickReplyVideo,
            onRemoveReplyAttachment: onRemoveReplyAttachment,
          ),
        ),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            onPressed: openReplyScreen,
            icon: const Icon(Icons.reply_rounded),
            tooltip: 'Reply in full screen',
          ),
          IconButton(
            onPressed: () {
              onClearThread(thread);
              Navigator.of(context).maybePop();
            },
            icon: const Icon(Icons.delete_outline_rounded),
            tooltip: 'Clear thread',
          ),
          if (keyboardVisible)
            IconButton(
              onPressed: () => FocusManager.instance.primaryFocus?.unfocus(),
              icon: const Icon(Icons.keyboard_hide_rounded),
              tooltip: 'Hide keyboard',
            ),
        ],
      ),
      body: SafeArea(
        bottom: !keyboardVisible,
        child: AnimatedPadding(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          padding: EdgeInsets.only(bottom: bottomInset),
          child: Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
            child: Column(
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            _TagChip(
                              label: thread['source']?.toString() ?? 'codex',
                            ),
                            if (thread['modelProvider']
                                    ?.toString()
                                    .isNotEmpty ==
                                true)
                              _TagChip(
                                label:
                                    thread['modelProvider']?.toString() ??
                                    'openai',
                              ),
                            if (thread['desktopDeviceId'] != null)
                              const _TagChip(label: 'Synced'),
                            if (thread['liveStatus']?.toString() == 'running')
                              const _TagChip(label: 'Live'),
                          ],
                        ),
                        if (thread['cwd']?.toString().trim().isNotEmpty ==
                            true) ...[
                          const SizedBox(height: 10),
                          Text(
                            thread['cwd']?.toString() ?? '',
                            style: const TextStyle(
                              color: Color(0xFF9EB1C6),
                              height: 1.4,
                            ),
                          ),
                        ],
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            FilledButton.icon(
                              onPressed: openReplyScreen,
                              icon: const Icon(Icons.reply_rounded),
                              label: const Text('Reply'),
                            ),
                            FilledButton.tonalIcon(
                              onPressed: () {
                                onReplyToThread(thread);
                                Navigator.of(context).maybePop();
                              },
                              icon: const Icon(Icons.edit_note_rounded),
                              label: const Text('Use in new'),
                            ),
                            FilledButton.tonalIcon(
                              onPressed: () => onOpenTerminal(thread),
                              icon: const Icon(Icons.terminal_rounded),
                              label: const Text('Terminal'),
                            ),
                            FilledButton.tonalIcon(
                              onPressed: () => onOpenOnDesktop(thread),
                              icon: const Icon(Icons.computer_rounded),
                              label: const Text('Desktop'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(18, 18, 18, 12),
                      child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                        stream: eventStream,
                        builder: (context, snapshot) {
                          final syncedEvents =
                              snapshot.data?.docs
                                  .map((doc) => {'id': doc.id, ...doc.data()})
                                  .toList() ??
                              const <Map<String, dynamic>>[];
                          final summaryTimeline =
                              _threadSummaryFallbackTimeline(thread);
                          final visibleEvents = syncedEvents.isNotEmpty
                              ? syncedEvents
                              : fallbackTimeline.isNotEmpty
                              ? fallbackTimeline
                              : summaryTimeline;
                          return ListView.separated(
                            keyboardDismissBehavior:
                                ScrollViewKeyboardDismissBehavior.onDrag,
                            padding: const EdgeInsets.only(top: 4, bottom: 8),
                            itemCount:
                                visibleEvents.length +
                                (syncedEvents.isEmpty ? 1 : 0),
                            separatorBuilder: (context, index) =>
                                const SizedBox(height: 10),
                            itemBuilder: (context, index) {
                              if (syncedEvents.isEmpty && index == 0) {
                                return Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0x12FFB25C),
                                    borderRadius: BorderRadius.circular(16),
                                    border: Border.all(
                                      color: const Color(0x33FFB25C),
                                    ),
                                  ),
                                  child: const Text(
                                    'DeskPilot is still syncing the full transcript. Showing the latest available conversation context for now.',
                                    style: TextStyle(
                                      color: Color(0xFFFFD4AE),
                                      height: 1.4,
                                    ),
                                  ),
                                );
                              }
                              final eventIndex = syncedEvents.isEmpty
                                  ? index - 1
                                  : index;
                              return _ThreadTranscriptBubble(
                                event: visibleEvents[eventIndex],
                              );
                            },
                          );
                        },
                      ),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                if (replyTarget.isNotEmpty)
                  _QuotedReplyPreview(
                    title: 'Reply target',
                    body: replyTarget,
                    color: const Color(0xFFFFE0AE),
                    maxHeight: 88,
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _CodexThreadReplyScreen extends StatelessWidget {
  const _CodexThreadReplyScreen({
    required this.thread,
    required this.eventStream,
    required this.fallbackTimeline,
    required this.threadReplyController,
    required this.threadReplyFocusNode,
    required this.threadReplyMediaAttachments,
    required this.isUploadingReplyMedia,
    required this.onSubmitReply,
    required this.onPickReplyImage,
    required this.onPickReplyVideo,
    required this.onRemoveReplyAttachment,
  });

  final Map<String, dynamic> thread;
  final Stream<QuerySnapshot<Map<String, dynamic>>>? eventStream;
  final List<Map<String, dynamic>> fallbackTimeline;
  final TextEditingController threadReplyController;
  final FocusNode threadReplyFocusNode;
  final List<_PromptMediaAttachment> threadReplyMediaAttachments;
  final bool isUploadingReplyMedia;
  final Future<void> Function(Map<String, dynamic> thread) onSubmitReply;
  final VoidCallback onPickReplyImage;
  final VoidCallback onPickReplyVideo;
  final ValueChanged<String> onRemoveReplyAttachment;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final keyboardVisible = bottomInset > 0;
    final title = thread['title']?.toString().trim().isNotEmpty == true
        ? thread['title']?.toString().trim() ?? 'Codex thread'
        : 'Codex thread';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Reply in thread'),
        actions: [
          if (keyboardVisible)
            IconButton(
              onPressed: () => FocusManager.instance.primaryFocus?.unfocus(),
              icon: const Icon(Icons.keyboard_hide_rounded),
              tooltip: 'Hide keyboard',
            ),
        ],
      ),
      body: SafeArea(
        bottom: !keyboardVisible,
        child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: eventStream,
          builder: (context, snapshot) {
            final syncedEvents =
                snapshot.data?.docs
                    .map((doc) => {'id': doc.id, ...doc.data()})
                    .toList() ??
                const <Map<String, dynamic>>[];
            final summaryTimeline = _threadSummaryFallbackTimeline(thread);
            final visibleEvents = syncedEvents.isNotEmpty
                ? syncedEvents
                : fallbackTimeline.isNotEmpty
                ? fallbackTimeline
                : summaryTimeline;
            final latestUserEvent = visibleEvents.reversed.firstWhere(
              (event) =>
                  event['role']?.toString() == 'user' &&
                  (event['text']?.toString().trim().isNotEmpty ?? false),
              orElse: () => const <String, dynamic>{},
            );
            final latestAssistantEvent = visibleEvents.reversed.firstWhere(
              (event) =>
                  event['role']?.toString() == 'assistant' &&
                  (event['text']?.toString().trim().isNotEmpty ?? false),
              orElse: () => const <String, dynamic>{},
            );
            final replyTarget =
                thread['lastUserMessage']?.toString().trim().isNotEmpty == true
                ? thread['lastUserMessage']?.toString().trim() ?? ''
                : latestUserEvent['text']?.toString().trim().isNotEmpty == true
                ? latestUserEvent['text']?.toString().trim() ?? ''
                : thread['title']?.toString() ?? '';
            final latestAssistantReply =
                thread['lastAssistantMessage']?.toString().trim().isNotEmpty ==
                    true
                ? thread['lastAssistantMessage']?.toString() ?? ''
                : latestAssistantEvent['text']?.toString() ?? '';

            return ListView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Review the full context below, then send your reply back into this same Codex thread on the desktop.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                        if (syncedEvents.isEmpty) ...[
                          const SizedBox(height: 10),
                          const Text(
                            'DeskPilot is still syncing the full transcript for this thread, so this reply screen is showing the latest available conversation context first.',
                            style: TextStyle(color: Color(0xFFFFD4AE)),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                if (replyTarget.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  _QuotedReplyPreview(
                    title: 'Replying to',
                    body: replyTarget,
                    color: const Color(0xFFFFE0AE),
                    maxHeight: 260,
                  ),
                ],
                if (latestAssistantReply.trim().isNotEmpty) ...[
                  const SizedBox(height: 12),
                  _QuotedReplyPreview(
                    title: 'Latest assistant reply',
                    body: latestAssistantReply,
                    color: const Color(0xFFB9EEFF),
                    maxHeight: 260,
                  ),
                ],
                if (visibleEvents.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Recent thread context',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 12),
                          ...visibleEvents
                              .skip(
                                visibleEvents.length > 3
                                    ? visibleEvents.length - 3
                                    : 0,
                              )
                              .map(
                                (event) => Padding(
                                  padding: const EdgeInsets.only(bottom: 10),
                                  child: _ThreadTranscriptBubble(event: event),
                                ),
                              ),
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Your reply',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 12),
                        _PromptMediaSection(
                          title: 'Media attachments',
                          subtitle:
                              'Attach images or video that Codex should use while continuing this thread.',
                          attachments: threadReplyMediaAttachments
                              .map((item) => item.toMap())
                              .toList(),
                          isUploading: isUploadingReplyMedia,
                          onAddImage: onPickReplyImage,
                          onAddVideo: onPickReplyVideo,
                          onRemove: onRemoveReplyAttachment,
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: threadReplyController,
                          focusNode: threadReplyFocusNode,
                          autofocus: true,
                          keyboardType: TextInputType.multiline,
                          textInputAction: TextInputAction.newline,
                          onTapOutside: (_) =>
                              FocusManager.instance.primaryFocus?.unfocus(),
                          scrollPadding: EdgeInsets.only(
                            bottom: bottomInset + 140,
                          ),
                          minLines: keyboardVisible ? 5 : 6,
                          maxLines: keyboardVisible ? 8 : 10,
                          decoration: const InputDecoration(
                            hintText: 'Ask Codex to continue from this thread.',
                          ),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton.icon(
                                onPressed: isUploadingReplyMedia
                                    ? null
                                    : () => onSubmitReply(thread),
                                icon: isUploadingReplyMedia
                                    ? const SizedBox(
                                        width: 18,
                                        height: 18,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                        ),
                                      )
                                    : const Icon(Icons.send_rounded),
                                label: Text(
                                  isUploadingReplyMedia
                                      ? 'Uploading...'
                                      : 'Send reply',
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            FilledButton.tonalIcon(
                              onPressed: threadReplyController.clear,
                              icon: const Icon(Icons.close_rounded),
                              label: const Text('Clear'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ThreadListItem extends StatelessWidget {
  const _ThreadListItem({
    required this.thread,
    required this.isSelected,
    required this.onTap,
    required this.onContinue,
    required this.onClear,
  });

  final Map<String, dynamic> thread;
  final bool isSelected;
  final VoidCallback onTap;
  final VoidCallback onContinue;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final preview = thread['lastUserMessage']?.toString().isNotEmpty == true
        ? thread['lastUserMessage']?.toString() ?? ''
        : thread['cwd']?.toString() ?? 'No preview available yet.';
    return InkWell(
      borderRadius: BorderRadius.circular(18),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isSelected ? const Color(0x1F38D7FF) : const Color(0x18121F2D),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(
            color: isSelected
                ? const Color(0xFF4AD7FF)
                : const Color(0x221E4A63),
          ),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 42,
              height: 42,
              decoration: BoxDecoration(
                color: const Color(0x2239D4FF),
                borderRadius: BorderRadius.circular(14),
              ),
              alignment: Alignment.center,
              child: const Icon(Icons.forum_rounded, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          thread['title']?.toString() ?? 'Codex thread',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      if (thread['updatedAt'] != null)
                        Text(
                          _formatRelativeTimestamp(thread['updatedAt']),
                          style: const TextStyle(
                            color: Color(0xFF8DA5BC),
                            fontSize: 12,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    preview,
                    style: const TextStyle(color: Color(0xFF9EB1C6)),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (thread['source']?.toString().isNotEmpty == true)
                        _TagChip(
                          label: thread['source']?.toString() ?? 'codex',
                        ),
                      if (thread['liveStatus']?.toString() == 'running')
                        const _TagChip(label: 'Live'),
                      FilledButton.tonalIcon(
                        onPressed: onContinue,
                        icon: const Icon(Icons.reply_rounded),
                        label: const Text('Reply'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            PopupMenuButton<String>(
              icon: const Icon(Icons.more_horiz_rounded),
              onSelected: (value) {
                if (value == 'continue') {
                  onContinue();
                } else if (value == 'clear') {
                  onClear();
                }
              },
              itemBuilder: (context) => const [
                PopupMenuItem<String>(
                  value: 'continue',
                  child: Text('Use in new prompt'),
                ),
                PopupMenuItem<String>(
                  value: 'clear',
                  child: Text('Clear chat'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _TerminalSessionScreen extends StatefulWidget {
  const _TerminalSessionScreen({
    required this.terminalId,
    required this.threadTitle,
    required this.workspacePath,
    required this.sessionStream,
    required this.onSendInput,
    required this.onStopSession,
  });

  final String terminalId;
  final String threadTitle;
  final String workspacePath;
  final Stream<DocumentSnapshot<Map<String, dynamic>>>? sessionStream;
  final Future<void> Function({
    required String desktopId,
    required String terminalId,
    required String input,
  })
  onSendInput;
  final Future<void> Function(Map<String, dynamic> session) onStopSession;

  @override
  State<_TerminalSessionScreen> createState() => _TerminalSessionScreenState();
}

class _TerminalSessionScreenState extends State<_TerminalSessionScreen> {
  final _terminalInputController = TextEditingController();
  final _terminalInputFocusNode = FocusNode(debugLabel: 'deskpilotTerminal');

  @override
  void dispose() {
    _terminalInputController.dispose();
    _terminalInputFocusNode.dispose();
    super.dispose();
  }

  Future<void> _submit(Map<String, dynamic> session) async {
    final input = _terminalInputController.text.trimRight();
    if (input.isEmpty) {
      _terminalInputFocusNode.requestFocus();
      return;
    }

    final desktopId = session['desktopDeviceId']?.toString() ?? '';
    if (desktopId.isEmpty) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text(
              'This terminal session is missing its desktop route.',
            ),
          ),
        );
      }
      return;
    }

    await widget.onSendInput(
      desktopId: desktopId,
      terminalId: widget.terminalId,
      input: input,
    );
    _terminalInputController.clear();
    if (mounted) {
      _terminalInputFocusNode.requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final keyboardVisible = bottomInset > 0;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Thread terminal'),
        actions: [
          if (keyboardVisible)
            IconButton(
              onPressed: () => FocusManager.instance.primaryFocus?.unfocus(),
              icon: const Icon(Icons.keyboard_hide_rounded),
              tooltip: 'Hide keyboard',
            ),
        ],
      ),
      body: SafeArea(
        bottom: !keyboardVisible,
        child: AnimatedPadding(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          padding: EdgeInsets.only(bottom: bottomInset),
          child: Padding(
            padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
            child: Column(
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.threadTitle,
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          widget.workspacePath,
                          style: const TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                        const SizedBox(height: 12),
                        const Text(
                          'This shell runs in the same workspace as the selected Codex thread, so you can inspect files or run commands without leaving this controller.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
                    stream: widget.sessionStream,
                    builder: (context, snapshot) {
                      final session = snapshot.data?.data();
                      final sessionData = {
                        'id': widget.terminalId,
                        ...?session,
                      };
                      final transcript =
                          sessionData['transcript']?.toString() ?? '';
                      final status =
                          sessionData['status']?.toString() ?? 'starting';
                      final closeReason =
                          sessionData['closeReason']?.toString() ?? '';
                      final shellName =
                          sessionData['shell']?.toString() ?? 'shell';

                      return Column(
                        children: [
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Row(
                                children: [
                                  _TagChip(label: status),
                                  const SizedBox(width: 8),
                                  _TagChip(label: shellName),
                                  const Spacer(),
                                  if (session != null &&
                                      !{
                                        'stopped',
                                        'exited',
                                        'error',
                                      }.contains(status))
                                    FilledButton.tonalIcon(
                                      onPressed: () =>
                                          widget.onStopSession(sessionData),
                                      icon: const Icon(
                                        Icons.stop_circle_outlined,
                                      ),
                                      label: const Text('Stop'),
                                    ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(height: 12),
                          Expanded(
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(18),
                                child: transcript.isEmpty
                                    ? Center(
                                        child: Text(
                                          session == null
                                              ? 'Waiting for your desktop to open the terminal session...'
                                              : 'The terminal is open. Run a command below to start streaming output.',
                                          style: const TextStyle(
                                            color: Color(0xFF9EB1C6),
                                          ),
                                          textAlign: TextAlign.center,
                                        ),
                                      )
                                    : SingleChildScrollView(
                                        keyboardDismissBehavior:
                                            ScrollViewKeyboardDismissBehavior
                                                .onDrag,
                                        child: SelectableText(
                                          transcript,
                                          style: const TextStyle(
                                            fontFamily: 'monospace',
                                            height: 1.4,
                                          ),
                                        ),
                                      ),
                              ),
                            ),
                          ),
                          if (closeReason.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            _TaskResponsePanel(
                              title: 'Terminal status',
                              body: closeReason,
                              color: const Color(0xFFFFE0AE),
                            ),
                          ],
                          const SizedBox(height: 12),
                          Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const Text(
                                    'Run command',
                                    style: TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  TextField(
                                    controller: _terminalInputController,
                                    focusNode: _terminalInputFocusNode,
                                    autofocus: true,
                                    keyboardType: TextInputType.multiline,
                                    textInputAction: TextInputAction.newline,
                                    onTapOutside: (_) => FocusManager
                                        .instance
                                        .primaryFocus
                                        ?.unfocus(),
                                    scrollPadding: EdgeInsets.only(
                                      bottom: bottomInset + 120,
                                    ),
                                    minLines: keyboardVisible ? 2 : 3,
                                    maxLines: keyboardVisible ? 4 : 6,
                                    decoration: const InputDecoration(
                                      hintText:
                                          'npm run dev, flutter analyze, ls, git status...',
                                    ),
                                  ),
                                  const SizedBox(height: 12),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: FilledButton.icon(
                                          onPressed: session == null
                                              ? null
                                              : () => _submit(sessionData),
                                          icon: const Icon(Icons.play_arrow),
                                          label: const Text('Run'),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      FilledButton.tonalIcon(
                                        onPressed:
                                            _terminalInputController.clear,
                                        icon: const Icon(Icons.close_rounded),
                                        label: const Text('Clear'),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

Map<String, dynamic>? _asStringKeyedMap(dynamic value) {
  if (value is! Map) {
    return null;
  }
  return value.map((key, item) => MapEntry(key.toString(), item));
}

String _taskTextFromContent(dynamic content) {
  if (content is! List) {
    return '';
  }

  return content
      .whereType<Map>()
      .map((entry) => entry['text']?.toString().trim() ?? '')
      .where((text) => text.isNotEmpty)
      .join('\n\n')
      .trim();
}

String _taskEventText(dynamic value) {
  if (value == null) {
    return '';
  }
  if (value is String) {
    return value.trim();
  }
  if (value is List) {
    return value
        .map((entry) => _taskEventText(entry))
        .where((text) => text.isNotEmpty)
        .join('\n\n')
        .trim();
  }
  if (value is Map) {
    final map = _asStringKeyedMap(value) ?? const <String, dynamic>{};
    final direct =
        [map['text'], map['message'], map['output'], map['arguments']]
            .map(_taskEventText)
            .firstWhere((text) => text.isNotEmpty, orElse: () => '');
    if (direct.isNotEmpty) {
      return direct;
    }
    return _taskTextFromContent(map['content']);
  }
  return value.toString().trim();
}

Map<String, dynamic>? _normalizeTaskConversationEvent(
  Map<String, dynamic> rawEvent,
  String prompt,
) {
  final type = rawEvent['type']?.toString() ?? '';
  final payload = _asStringKeyedMap(rawEvent['payload']);
  final item = _asStringKeyedMap(rawEvent['item']);
  final itemType =
      item?['type']?.toString() ?? payload?['type']?.toString() ?? '';
  final role = item?['role']?.toString() ?? payload?['role']?.toString() ?? '';
  final phase =
      item?['phase']?.toString() ?? payload?['phase']?.toString() ?? '';

  if (type == 'thread.started') {
    final threadId = rawEvent['thread_id']?.toString().trim() ?? '';
    return {
      'role': 'tool',
      'phase': 'thread',
      'title': 'Thread linked',
      'text': threadId.isNotEmpty
          ? 'Connected to Codex thread $threadId.'
          : 'Connected to a Codex thread.',
    };
  }

  if (itemType == 'function_call' ||
      payload?['type']?.toString() == 'function_call') {
    final itemName = item?['name']?.toString().trim() ?? '';
    final payloadName = payload?['name']?.toString().trim() ?? '';
    final title = itemName.isNotEmpty
        ? itemName
        : payloadName.isNotEmpty
        ? payloadName
        : 'Tool call';
    final args = _taskEventText(item?['arguments'] ?? payload?['arguments']);
    return {
      'role': 'tool',
      'phase': 'call',
      'title': title,
      'text': args.isNotEmpty ? args : '$title started.',
    };
  }

  if (itemType == 'function_call_output' ||
      payload?['type']?.toString() == 'function_call_output') {
    final output = _taskEventText(item?['output'] ?? payload?['output']);
    if (output.isEmpty) {
      return null;
    }
    return {
      'role': 'tool',
      'phase': 'result',
      'title': 'Tool output',
      'text': output,
    };
  }

  final assistantText = [
    _taskEventText(item?['text']),
    _taskTextFromContent(item?['content']),
    _taskEventText(payload?['text']),
    _taskTextFromContent(payload?['content']),
    _taskEventText(rawEvent['text']),
  ].firstWhere((text) => text.isNotEmpty, orElse: () => '');

  final isAssistantMessage =
      itemType == 'agent_message' ||
      (itemType == 'message' && role == 'assistant') ||
      (payload?['type']?.toString() == 'message' && role == 'assistant');
  final isAssistantCommentary =
      phase == 'commentary' ||
      itemType.contains('reason') ||
      type.contains('reason') ||
      type.contains('commentary');

  if (isAssistantMessage || isAssistantCommentary) {
    if (assistantText.isEmpty || assistantText == prompt.trim()) {
      return null;
    }
    return {
      'role': 'assistant',
      'phase': isAssistantCommentary
          ? 'thinking'
          : (phase.isNotEmpty ? phase : 'reply'),
      'title': isAssistantCommentary ? 'Thinking' : 'Assistant',
      'text': assistantText,
    };
  }

  if (role == 'user' || payload?['role']?.toString() == 'user') {
    final userText = assistantText;
    if (userText.isEmpty || userText == prompt.trim()) {
      return null;
    }
    return {
      'role': 'user',
      'phase': phase.isNotEmpty ? phase : 'prompt',
      'title': 'You',
      'text': userText,
    };
  }

  final genericText = assistantText;
  if (genericText.isEmpty) {
    return null;
  }

  return {
    'role': 'tool',
    'phase': phase.isNotEmpty ? phase : (type.isNotEmpty ? type : 'event'),
    'title': itemType.isNotEmpty ? itemType.replaceAll('_', ' ') : 'Run event',
    'text': genericText,
  };
}

List<Map<String, dynamic>> _taskConversationTimeline(
  Map<String, dynamic> task,
) {
  final prompt = task['prompt']?.toString().trim() ?? '';
  final finalMessage = task['finalMessage']?.toString().trim() ?? '';
  final rawEvents = (task['events'] as List<dynamic>? ?? const []);
  final normalized = <Map<String, dynamic>>[];

  for (final raw in rawEvents) {
    final event = _asStringKeyedMap(raw);
    if (event == null) {
      continue;
    }
    final normalizedEvent = _normalizeTaskConversationEvent(event, prompt);
    if (normalizedEvent == null) {
      continue;
    }
    normalized.add({
      'id': 'task-event-${normalized.length + 1}',
      'ordinal': normalized.length + 1,
      ...normalizedEvent,
    });
  }

  final hasFinalReply = normalized.any(
    (event) =>
        event['role']?.toString() == 'assistant' &&
        event['text']?.toString().trim() == finalMessage,
  );
  if (finalMessage.isNotEmpty && !hasFinalReply) {
    normalized.add({
      'id': 'task-final-${normalized.length + 1}',
      'ordinal': normalized.length + 1,
      'role': 'assistant',
      'phase': 'reply',
      'title': 'Assistant',
      'text': finalMessage,
    });
  }

  return normalized;
}

String _cleanTaskLogLine(String value) {
  final trimmed = value.trim();
  if (trimmed.isEmpty) {
    return '';
  }
  return trimmed.replaceFirst(RegExp(r'^\[[^\]]+\]\s*'), '').trim();
}

List<Map<String, dynamic>> _taskLogFallbackTimeline(
  String logs, {
  required String status,
}) {
  final lines = logs
      .split('\n')
      .map(_cleanTaskLogLine)
      .where((line) => line.isNotEmpty)
      .toList();
  if (lines.isEmpty) {
    return const <Map<String, dynamic>>[];
  }

  final isWaitingApproval = status == 'waiting_approval';
  final visibleLines = lines.length > 8
      ? lines.sublist(lines.length - 8)
      : lines;

  return <Map<String, dynamic>>[
    <String, dynamic>{
      'id': 'task-log-fallback',
      'ordinal': 1,
      'role': isWaitingApproval ? 'system' : 'assistant',
      'phase': isWaitingApproval ? 'approval' : 'thinking',
      'title': isWaitingApproval ? 'Waiting for approval' : 'Live run feed',
      'text': visibleLines.join('\n'),
    },
  ];
}

List<Map<String, dynamic>> _threadSummaryFallbackTimeline(
  Map<String, dynamic> thread,
) {
  final events = <Map<String, dynamic>>[];
  final lastUserMessage = thread['lastUserMessage']?.toString().trim() ?? '';
  final lastAssistantMessage =
      thread['lastAssistantMessage']?.toString().trim() ?? '';
  final title = thread['title']?.toString().trim() ?? 'Codex thread';

  if (lastUserMessage.isNotEmpty) {
    events.add({
      'id': 'thread-summary-user',
      'ordinal': events.length + 1,
      'role': 'user',
      'phase': 'prompt',
      'title': 'You',
      'text': lastUserMessage,
    });
  } else if (title.isNotEmpty) {
    events.add({
      'id': 'thread-summary-title',
      'ordinal': events.length + 1,
      'role': 'user',
      'phase': 'prompt',
      'title': 'Thread',
      'text': title,
    });
  }

  if (lastAssistantMessage.isNotEmpty) {
    events.add({
      'id': 'thread-summary-assistant',
      'ordinal': events.length + 1,
      'role': 'assistant',
      'phase': 'reply',
      'title': 'Assistant',
      'text': lastAssistantMessage,
    });
  }

  return events;
}

List<Map<String, dynamic>> _syntheticTaskConversationTimeline(
  Map<String, dynamic> task, {
  required String status,
  String logs = '',
}) {
  final events = <Map<String, dynamic>>[];
  final prompt = task['prompt']?.toString().trim() ?? '';
  final replyTarget = task['replyToPrompt']?.toString().trim() ?? '';
  final finalMessage = task['finalMessage']?.toString().trim() ?? '';
  final approvalReason = task['approvalReason']?.toString().trim() ?? '';
  final queueReason = task['queueReason']?.toString().trim() ?? '';
  final taskError = task['error']?.toString().trim() ?? '';
  final userText = replyTarget.isNotEmpty ? replyTarget : prompt;

  if (userText.isNotEmpty) {
    events.add({
      'id': 'synthetic-user',
      'ordinal': events.length + 1,
      'role': 'user',
      'phase': 'prompt',
      'title': 'You',
      'text': userText,
    });
  }

  if (finalMessage.isNotEmpty) {
    events.add({
      'id': 'synthetic-assistant',
      'ordinal': events.length + 1,
      'role': 'assistant',
      'phase': 'reply',
      'title': 'Assistant',
      'text': finalMessage,
    });
    return events;
  }

  if (taskError.isNotEmpty) {
    events.add({
      'id': 'synthetic-error',
      'ordinal': events.length + 1,
      'role': 'error',
      'phase': 'error',
      'title': 'Task error',
      'text': taskError,
    });
    return events;
  }

  if (approvalReason.isNotEmpty) {
    events.add({
      'id': 'synthetic-approval',
      'ordinal': events.length + 1,
      'role': 'system',
      'phase': 'approval',
      'title': 'Approval required',
      'text': approvalReason,
    });
    return events;
  }

  if (queueReason.isNotEmpty) {
    events.add({
      'id': 'synthetic-queue',
      'ordinal': events.length + 1,
      'role': 'system',
      'phase': 'queued',
      'title': 'Queued',
      'text': queueReason,
    });
    return events;
  }

  final logFallback = _taskLogFallbackTimeline(logs, status: status);
  if (logFallback.isNotEmpty) {
    return [...events, ...logFallback];
  }

  events.add({
    'id': 'synthetic-pending',
    'ordinal': events.length + 1,
    'role': 'system',
    'phase': status.isNotEmpty ? status : 'pending',
    'title': status == 'waiting_approval'
        ? 'Waiting for approval'
        : 'Connecting to Codex',
    'text':
        'DeskPilot is connecting this run to the live Codex transcript. Keep this screen open and new replies will appear here.',
  });
  return events;
}

Stream<QuerySnapshot<Map<String, dynamic>>>? _relatedReplyTaskStream(
  Map<String, dynamic> task,
) {
  final taskId = task['id']?.toString() ?? '';
  final ownerUid = task['ownerUid']?.toString() ?? '';
  final desktopId = task['desktopDeviceId']?.toString() ?? '';
  if (taskId.isEmpty || ownerUid.isEmpty || desktopId.isEmpty) {
    return null;
  }

  return FirebaseFirestore.instance
      .collection('desktopTasks')
      .where('ownerUid', isEqualTo: ownerUid)
      .where('desktopDeviceId', isEqualTo: desktopId)
      .where('continuedFromTaskId', isEqualTo: taskId)
      .snapshots();
}

int _timelineDateSortValue(Map<String, dynamic> value) {
  final timestamp = value['createdAt'] ?? value['updatedAt'];
  if (timestamp is Timestamp) {
    return timestamp.toDate().millisecondsSinceEpoch;
  }
  return 0;
}

List<Map<String, dynamic>> _supplementalReplyTimeline({
  required Map<String, dynamic> rootTask,
  required List<Map<String, dynamic>> baseTimeline,
  required List<Map<String, dynamic>> replyTasks,
}) {
  if (replyTasks.isEmpty) {
    return const <Map<String, dynamic>>[];
  }

  final seenUserTexts = <String>{
    for (final event in baseTimeline)
      if (event['role']?.toString() == 'user')
        event['text']?.toString().trim().toLowerCase() ?? '',
  }..remove('');
  final seenAssistantTexts = <String>{
    for (final event in baseTimeline)
      if (event['role']?.toString() == 'assistant')
        event['text']?.toString().trim().toLowerCase() ?? '',
  }..remove('');
  final seenSystemTexts = <String>{
    for (final event in baseTimeline)
      if (event['role']?.toString() != 'user' &&
          event['role']?.toString() != 'assistant')
        event['text']?.toString().trim().toLowerCase() ?? '',
  }..remove('');

  final sortedTasks = [...replyTasks]
    ..sort(
      (a, b) => _timelineDateSortValue(a).compareTo(_timelineDateSortValue(b)),
    );

  final supplemental = <Map<String, dynamic>>[];
  for (final replyTask in sortedTasks) {
    final replyTaskId = replyTask['id']?.toString() ?? '';
    if (replyTaskId.isEmpty || replyTaskId == rootTask['id']?.toString()) {
      continue;
    }

    final prompt = replyTask['prompt']?.toString().trim() ?? '';
    final promptKey = prompt.toLowerCase();
    if (promptKey.isNotEmpty && !seenUserTexts.contains(promptKey)) {
      supplemental.add({
        'id': 'reply-task-$replyTaskId-user',
        'ordinal': baseTimeline.length + supplemental.length + 1,
        'role': 'user',
        'phase': 'prompt',
        'title': 'You',
        'text': prompt,
      });
      seenUserTexts.add(promptKey);
    }

    final finalMessage = replyTask['finalMessage']?.toString().trim() ?? '';
    final finalKey = finalMessage.toLowerCase();
    if (finalKey.isNotEmpty && !seenAssistantTexts.contains(finalKey)) {
      supplemental.add({
        'id': 'reply-task-$replyTaskId-assistant',
        'ordinal': baseTimeline.length + supplemental.length + 1,
        'role': 'assistant',
        'phase': 'reply',
        'title': 'Assistant',
        'text': finalMessage,
      });
      seenAssistantTexts.add(finalKey);
      continue;
    }

    final status = replyTask['status']?.toString() ?? 'queued';
    final logs = (replyTask['logs'] as List<dynamic>? ?? const [])
        .map((entry) => entry.toString())
        .join('\n');
    final fallback = _taskLogFallbackTimeline(logs, status: status);
    String systemText = fallback.isNotEmpty
        ? fallback.first['text']?.toString().trim() ?? ''
        : '';
    String systemTitle = fallback.isNotEmpty
        ? fallback.first['title']?.toString().trim() ?? 'Live run feed'
        : 'Live run feed';
    if (systemText.isEmpty) {
      if (status == 'queued') {
        systemTitle = 'Queued follow-up';
        systemText =
            'DeskPilot queued this reply and is attaching it to the same Codex thread.';
      } else if (status == 'waiting_approval') {
        systemTitle = 'Approval required';
        systemText =
            replyTask['approvalReason']?.toString().trim().isNotEmpty == true
            ? replyTask['approvalReason']?.toString().trim() ?? ''
            : 'DeskPilot is waiting for approval before running this reply.';
      } else if (status == 'running') {
        systemTitle = 'Live run feed';
        systemText = 'Codex is working on this follow-up reply.';
      } else if (status == 'failed') {
        systemTitle = 'Task error';
        systemText = replyTask['error']?.toString().trim().isNotEmpty == true
            ? replyTask['error']?.toString().trim() ?? ''
            : 'DeskPilot could not finish this follow-up reply.';
      } else if (status == 'cancelled') {
        systemTitle = 'Reply stopped';
        systemText = 'This follow-up reply was cancelled before it finished.';
      }
    }
    final systemKey = systemText.toLowerCase();
    if (systemKey.isNotEmpty && !seenSystemTexts.contains(systemKey)) {
      supplemental.add({
        'id': 'reply-task-$replyTaskId-system',
        'ordinal': baseTimeline.length + supplemental.length + 1,
        'role': status == 'failed' ? 'error' : 'system',
        'phase': status == 'waiting_approval'
            ? 'approval'
            : status == 'failed'
            ? 'error'
            : 'thinking',
        'title': systemTitle,
        'text': systemText,
      });
      seenSystemTexts.add(systemKey);
    }
  }

  return supplemental;
}

class _ThreadTranscriptBubble extends StatelessWidget {
  const _ThreadTranscriptBubble({required this.event});

  final Map<String, dynamic> event;

  @override
  Widget build(BuildContext context) {
    final role =
        event['role']?.toString() ?? event['type']?.toString() ?? 'event';
    final phase = event['phase']?.toString() ?? '';
    final isUser = role == 'user';
    final isAssistant = role == 'assistant';
    final backgroundColor = isUser
        ? const Color(0x2238D7FF)
        : isAssistant
        ? const Color(0x181A3B52)
        : const Color(0x14101928);
    final borderColor = isUser
        ? const Color(0xFF4AD7FF)
        : isAssistant
        ? const Color(0x2238D7FF)
        : const Color(0x221E4A63);

    return Align(
      alignment: isUser ? Alignment.centerRight : Alignment.centerLeft,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: backgroundColor,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: borderColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _TagChip(label: role.replaceAll('_', ' ')),
                  if (phase.isNotEmpty) _TagChip(label: phase),
                ],
              ),
              if (event['title']?.toString().isNotEmpty == true) ...[
                const SizedBox(height: 10),
                Text(
                  event['title']?.toString() ?? '',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ],
              const SizedBox(height: 10),
              SelectableText(event['text']?.toString() ?? ''),
            ],
          ),
        ),
      ),
    );
  }
}

class _ConsoleTab extends StatelessWidget {
  const _ConsoleTab({
    required this.email,
    required this.desktop,
    required this.desktopConnected,
    required this.desktops,
    required this.statusBanner,
    required this.selectedDesktopId,
    required this.promptController,
    required this.promptFocusNode,
    required this.tasks,
    required this.isSubmitting,
    required this.isUploadingMedia,
    required this.isListening,
    required this.agentRuntimes,
    required this.selectedAgentRuntimeId,
    required this.continuationThreadId,
    required this.continuationPromptPreview,
    required this.promptMediaAttachments,
    required this.onSelectedDesktop,
    required this.onOpenThreads,
    required this.onOpenRunning,
    required this.onOpenLive,
    required this.onOpenTools,
    required this.onSubmit,
    required this.onVoicePressed,
    required this.onAgentRuntimeChanged,
    required this.onPickPromptImage,
    required this.onPickPromptVideo,
    required this.onRemovePromptAttachment,
    required this.onOpenOnDesktop,
    required this.onOpenTerminal,
    required this.onOpenDetails,
    required this.onApproveTask,
    required this.onDenyTask,
    required this.onCancelTask,
    required this.onContinueTask,
    required this.onDeleteTask,
    required this.onClearContinuation,
  });

  final String email;
  final Map<String, dynamic>? desktop;
  final bool desktopConnected;
  final List<Map<String, dynamic>> desktops;
  final String statusBanner;
  final String? selectedDesktopId;
  final TextEditingController promptController;
  final FocusNode promptFocusNode;
  final List<Map<String, dynamic>> tasks;
  final bool isSubmitting;
  final bool isUploadingMedia;
  final bool isListening;
  final List<Map<String, dynamic>> agentRuntimes;
  final String selectedAgentRuntimeId;
  final String? continuationThreadId;
  final String? continuationPromptPreview;
  final List<_PromptMediaAttachment> promptMediaAttachments;
  final ValueChanged<String?> onSelectedDesktop;
  final VoidCallback onOpenThreads;
  final VoidCallback onOpenRunning;
  final VoidCallback onOpenLive;
  final VoidCallback onOpenTools;
  final VoidCallback onSubmit;
  final VoidCallback onVoicePressed;
  final ValueChanged<String?> onAgentRuntimeChanged;
  final VoidCallback onPickPromptImage;
  final VoidCallback onPickPromptVideo;
  final ValueChanged<String> onRemovePromptAttachment;
  final ValueChanged<Map<String, dynamic>> onOpenOnDesktop;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;
  final ValueChanged<Map<String, dynamic>> onOpenDetails;
  final ValueChanged<Map<String, dynamic>> onApproveTask;
  final ValueChanged<Map<String, dynamic>> onDenyTask;
  final ValueChanged<Map<String, dynamic>> onCancelTask;
  final ValueChanged<Map<String, dynamic>> onContinueTask;
  final ValueChanged<Map<String, dynamic>> onDeleteTask;
  final VoidCallback onClearContinuation;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final keyboardVisible = bottomInset > 0;
    final runtimeLockedToCodex = continuationThreadId != null;
    final runtimeChoices = runtimeLockedToCodex &&
            !agentRuntimes.any((runtime) => runtime['id']?.toString() == 'codex')
        ? <Map<String, dynamic>>[
            const <String, dynamic>{'id': 'codex', 'name': 'Codex CLI'},
            ...agentRuntimes,
          ]
        : agentRuntimes;
    final latestTask = tasks.isNotEmpty ? tasks.first : null;
    final runningCount = tasks
        .where((task) => task['status']?.toString() == 'running')
        .length;
    final needsAttentionCount = tasks
        .where(
          (task) => {
            'failed',
            'waiting_approval',
          }.contains(task['status']?.toString()),
        )
        .length;

    return ListView(
      padding: EdgeInsets.fromLTRB(16, 16, 16, keyboardVisible ? 24 : 16),
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      children: [
        if (!keyboardVisible) ...[
          _ConsoleHeaderCard(
            email: email,
            desktop: desktop,
            desktopConnected: desktopConnected,
            desktops: desktops,
            selectedDesktopId: selectedDesktopId,
            statusBanner: statusBanner,
            runningCount: runningCount,
            needsAttentionCount: needsAttentionCount,
            onSelectedDesktop: onSelectedDesktop,
            onOpenThreads: onOpenThreads,
            onOpenRunning: onOpenRunning,
            onOpenLive: onOpenLive,
            onOpenTools: onOpenTools,
          ),
          const SizedBox(height: 12),
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'New prompt',
                        style: TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (continuationThreadId != null)
                      IconButton.filledTonal(
                        onPressed: onClearContinuation,
                        icon: const Icon(Icons.close_rounded),
                        tooltip: 'Clear thread',
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  desktop == null
                      ? 'Choose a desktop first.'
                      : 'Send directly to ${desktop!['name']} and keep the rest of the workflow just below.',
                  style: const TextStyle(color: Color(0xFF9EB1C6)),
                ),
                if (continuationThreadId != null) ...[
                  const SizedBox(height: 12),
                  _QuotedReplyPreview(
                    title: 'Replying to',
                    body: continuationPromptPreview?.isNotEmpty == true
                        ? continuationPromptPreview!
                        : continuationThreadId!,
                    color: const Color(0xFFB9EEFF),
                    maxHeight: 92,
                  ),
                ],
                const SizedBox(height: 12),
                _PromptMediaSection(
                  title: 'Media attachments',
                  subtitle:
                      'Attach images or video that Codex should inspect while it works on this prompt.',
                  attachments: promptMediaAttachments
                      .map((item) => item.toMap())
                      .toList(),
                  isUploading: isUploadingMedia,
                  onAddImage: onPickPromptImage,
                  onAddVideo: onPickPromptVideo,
                  onRemove: onRemovePromptAttachment,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: promptController,
                  focusNode: promptFocusNode,
                  keyboardType: TextInputType.multiline,
                  textInputAction: TextInputAction.newline,
                  textCapitalization: TextCapitalization.sentences,
                  enableInteractiveSelection: true,
                  showCursor: true,
                  onTapOutside: (_) =>
                      FocusManager.instance.primaryFocus?.unfocus(),
                  scrollPadding: EdgeInsets.only(bottom: bottomInset + 120),
                  minLines: keyboardVisible ? 3 : 4,
                  maxLines: keyboardVisible ? 6 : 8,
                  decoration: const InputDecoration(
                    hintText: 'Tell DeskPilot what to do on your computer.',
                  ),
                ),
                if (runtimeChoices.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    key: ValueKey(
                      'prompt-runtime-$selectedAgentRuntimeId-$runtimeLockedToCodex',
                    ),
                    initialValue: runtimeLockedToCodex
                        ? 'codex'
                        : selectedAgentRuntimeId,
                    decoration: const InputDecoration(
                      labelText: 'Agent runtime',
                    ),
                    items: runtimeChoices
                        .map(
                          (runtime) => DropdownMenuItem<String>(
                            value: runtime['id']?.toString() ?? 'codex',
                            child: Text(
                              runtime['name']?.toString() ?? 'Codex CLI',
                            ),
                          ),
                        )
                        .toList(),
                    onChanged: runtimeLockedToCodex
                        ? null
                        : onAgentRuntimeChanged,
                  ),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed:
                            desktop == null ||
                                !desktopConnected ||
                                isSubmitting ||
                                isUploadingMedia
                            ? null
                            : onSubmit,
                        icon: isSubmitting
                            ? const SizedBox(
                                width: 18,
                                height: 18,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.send_rounded),
                        label: Text(
                          isSubmitting
                              ? 'Sending...'
                              : isUploadingMedia
                              ? 'Uploading...'
                              : 'Send prompt',
                        ),
                      ),
                    ),
                    const SizedBox(width: 10),
                    IconButton.filledTonal(
                      onPressed: onVoicePressed,
                      icon: Icon(
                        isListening
                            ? Icons.mic_rounded
                            : Icons.mic_none_rounded,
                      ),
                    ),
                  ],
                ),
                if (!keyboardVisible && latestTask != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0x181A3B52),
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: const Color(0x2238D7FF)),
                    ),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.run_circle_outlined,
                          color: Color(0xFF7ED8FF),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'Latest run: ${latestTask['status']?.toString() ?? 'queued'}',
                                style: const TextStyle(
                                  color: Color(0xFF96E8FF),
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                latestTask['prompt']?.toString() ??
                                    'Latest task',
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                        FilledButton.tonalIcon(
                          onPressed: () => onOpenDetails(latestTask),
                          icon: const Icon(Icons.open_in_new_rounded),
                          label: const Text('Details'),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        if (!keyboardVisible && desktop != null) ...[
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Row(
                children: [
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Desktop tools',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        SizedBox(height: 6),
                        Text(
                          'Launch apps, open sockets, and adjust workspace defaults from one place.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 12),
                  FilledButton.tonalIcon(
                    onPressed: onOpenTools,
                    icon: const Icon(Icons.tune_rounded),
                    label: const Text('Open'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
        ],
        Text(
          'Recent runs',
          style: Theme.of(
            context,
          ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        if (tasks.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text(
                'No tasks yet. Send one from here or from the desktop client and it will show up in this same feed.',
              ),
            ),
          )
        else
          ...tasks.map(
            (task) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _ConsoleTaskCard(
                task: task,
                onOpenDetails: () => onOpenDetails(task),
                onOpenOnDesktop: () => onOpenOnDesktop(task),
                onOpenTerminal: () => onOpenTerminal(task),
                onApproveTask: () => onApproveTask(task),
                onDenyTask: () => onDenyTask(task),
                onCancelTask: () => onCancelTask(task),
                onContinueTask: () => onContinueTask(task),
                onDeleteTask: () => onDeleteTask(task),
              ),
            ),
          ),
        const SizedBox(height: 12),
      ],
    );
  }
}

class _RunningTab extends StatelessWidget {
  const _RunningTab({
    required this.desktop,
    required this.codexProcesses,
    required this.tasks,
    required this.onOpenDetails,
    required this.onOpenOnDesktop,
    required this.onOpenTerminal,
    required this.onApproveTask,
    required this.onDenyTask,
    required this.onCancelTask,
    required this.onContinueTask,
    required this.onDeleteTask,
  });

  final Map<String, dynamic>? desktop;
  final List<Map<String, dynamic>> codexProcesses;
  final List<Map<String, dynamic>> tasks;
  final ValueChanged<Map<String, dynamic>> onOpenDetails;
  final ValueChanged<Map<String, dynamic>> onOpenOnDesktop;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;
  final ValueChanged<Map<String, dynamic>> onApproveTask;
  final ValueChanged<Map<String, dynamic>> onDenyTask;
  final ValueChanged<Map<String, dynamic>> onCancelTask;
  final ValueChanged<Map<String, dynamic>> onContinueTask;
  final ValueChanged<Map<String, dynamic>> onDeleteTask;

  @override
  Widget build(BuildContext context) {
    final running = tasks
        .where((task) => task['status']?.toString() == 'running')
        .toList(growable: false);
    final waitingApproval = tasks
        .where((task) => task['status']?.toString() == 'waiting_approval')
        .toList(growable: false);
    final queued = tasks
        .where((task) => task['status']?.toString() == 'queued')
        .toList(growable: false);

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
      children: [
        _PageHeroCard(
          eyebrow: 'DeskPilot',
          title: desktop == null
              ? 'Running work'
              : 'Running on ${desktop!['name']}',
          description:
              'Everything still in flight lives here: live Codex work, approval-gated runs, and replies waiting for parent threads to finish syncing.',
          chips: [
            '${running.length} live',
            '${waitingApproval.length} approvals',
            '${queued.length} queued',
          ],
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Codex processes',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'This mirrors the live Codex work DeskPilot can see on the desktop right now.',
                  style: TextStyle(color: Color(0xFF9EB1C6), height: 1.4),
                ),
                const SizedBox(height: 12),
                if (codexProcesses.isEmpty)
                  const Text(
                    'No live Codex processes are visible right now.',
                    style: TextStyle(color: Color(0xFF9EB1C6)),
                  )
                else
                  ...codexProcesses.map(
                    (process) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          color: const Color(0x18121F2D),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: const Color(0x221E4A63)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _TagChip(
                                  label:
                                      process['source']?.toString() ?? 'codex',
                                ),
                                if (process['threadId']
                                        ?.toString()
                                        .isNotEmpty ==
                                    true)
                                  _TagChip(
                                    label: (() {
                                      final threadId =
                                          process['threadId']?.toString() ?? '';
                                      return threadId.length > 8
                                          ? threadId.substring(0, 8)
                                          : threadId;
                                    })(),
                                  ),
                                if (process['runtime']?.toString().isNotEmpty ==
                                    true)
                                  _TagChip(
                                    label: process['runtime']?.toString() ?? '',
                                  ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            Text(
                              process['command']?.toString() ?? 'Codex process',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            if (process['cwd']?.toString().isNotEmpty == true)
                              Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: Text(
                                  process['cwd']?.toString() ?? '',
                                  style: const TextStyle(
                                    color: Color(0xFF9EB1C6),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        _RunningTaskSection(
          title: 'Running now',
          subtitle:
              'These prompts are currently executing on the desktop. Multiple unrelated prompts can run at the same time.',
          tasks: running,
          emptyMessage: 'No Codex runs are active right now.',
          onOpenDetails: onOpenDetails,
          onOpenOnDesktop: onOpenOnDesktop,
          onOpenTerminal: onOpenTerminal,
          onApproveTask: onApproveTask,
          onDenyTask: onDenyTask,
          onCancelTask: onCancelTask,
          onContinueTask: onContinueTask,
          onDeleteTask: onDeleteTask,
        ),
        const SizedBox(height: 12),
        _RunningTaskSection(
          title: 'Waiting for approval',
          subtitle:
              'These runs are paused until you approve or reject them. Replies that depend on them will wait here too.',
          tasks: waitingApproval,
          emptyMessage: 'Nothing is waiting for local approval.',
          onOpenDetails: onOpenDetails,
          onOpenOnDesktop: onOpenOnDesktop,
          onOpenTerminal: onOpenTerminal,
          onApproveTask: onApproveTask,
          onDenyTask: onDenyTask,
          onCancelTask: onCancelTask,
          onContinueTask: onContinueTask,
          onDeleteTask: onDeleteTask,
        ),
        const SizedBox(height: 12),
        _RunningTaskSection(
          title: 'Waiting to start',
          subtitle:
              'These prompts are blocked by approval or thread-sync dependencies, not by other unrelated runs.',
          tasks: queued,
          emptyMessage:
              'Nothing is waiting on approval or thread sync right now.',
          onOpenDetails: onOpenDetails,
          onOpenOnDesktop: onOpenOnDesktop,
          onOpenTerminal: onOpenTerminal,
          onApproveTask: onApproveTask,
          onDenyTask: onDenyTask,
          onCancelTask: onCancelTask,
          onContinueTask: onContinueTask,
          onDeleteTask: onDeleteTask,
        ),
      ],
    );
  }
}

class _RunningTaskSection extends StatelessWidget {
  const _RunningTaskSection({
    required this.title,
    required this.subtitle,
    required this.tasks,
    required this.emptyMessage,
    required this.onOpenDetails,
    required this.onOpenOnDesktop,
    required this.onOpenTerminal,
    required this.onApproveTask,
    required this.onDenyTask,
    required this.onCancelTask,
    required this.onContinueTask,
    required this.onDeleteTask,
  });

  final String title;
  final String subtitle;
  final List<Map<String, dynamic>> tasks;
  final String emptyMessage;
  final ValueChanged<Map<String, dynamic>> onOpenDetails;
  final ValueChanged<Map<String, dynamic>> onOpenOnDesktop;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;
  final ValueChanged<Map<String, dynamic>> onApproveTask;
  final ValueChanged<Map<String, dynamic>> onDenyTask;
  final ValueChanged<Map<String, dynamic>> onCancelTask;
  final ValueChanged<Map<String, dynamic>> onContinueTask;
  final ValueChanged<Map<String, dynamic>> onDeleteTask;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            Text(subtitle, style: const TextStyle(color: Color(0xFF9EB1C6))),
            const SizedBox(height: 14),
            if (tasks.isEmpty)
              Text(
                emptyMessage,
                style: const TextStyle(color: Color(0xFF9EB1C6)),
              )
            else
              ...tasks.map(
                (task) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: _ConsoleTaskCard(
                    task: task,
                    onOpenDetails: () => onOpenDetails(task),
                    onOpenOnDesktop: () => onOpenOnDesktop(task),
                    onOpenTerminal: () => onOpenTerminal(task),
                    onApproveTask: () => onApproveTask(task),
                    onDenyTask: () => onDenyTask(task),
                    onCancelTask: () => onCancelTask(task),
                    onContinueTask: () => onContinueTask(task),
                    onDeleteTask: () => onDeleteTask(task),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _DesktopToolsScreen extends StatelessWidget {
  const _DesktopToolsScreen({
    required this.desktop,
    required this.ownerUid,
    required this.desktopId,
    required this.selectedSandbox,
    required this.selectedWorkspaceId,
    required this.appSearchController,
    required this.customPathController,
    required this.socketPortController,
    required this.onSandboxChanged,
    required this.onWorkspaceChanged,
    required this.onLaunchApplication,
    required this.onOpenWorkspaceInApplication,
    required this.onRefreshApplications,
    required this.onOpenSocket,
    required this.onCloseSocket,
    required this.onCopySocketUrl,
  });

  final Map<String, dynamic> desktop;
  final String ownerUid;
  final String desktopId;
  final String selectedSandbox;
  final String? selectedWorkspaceId;
  final TextEditingController appSearchController;
  final TextEditingController customPathController;
  final TextEditingController socketPortController;
  final ValueChanged<String> onSandboxChanged;
  final ValueChanged<String?> onWorkspaceChanged;
  final Future<void> Function(String appName, String? appPath)
  onLaunchApplication;
  final Future<void> Function(
    String applicationId,
    String appName,
    String? appPath,
    String workspacePath,
  )
  onOpenWorkspaceInApplication;
  final Future<void> Function() onRefreshApplications;
  final VoidCallback onOpenSocket;
  final ValueChanged<Map<String, dynamic>> onCloseSocket;
  final ValueChanged<String> onCopySocketUrl;

  Stream<QuerySnapshot<Map<String, dynamic>>> _socketStream() {
    return FirebaseFirestore.instance
        .collection('desktopSockets')
        .where('ownerUid', isEqualTo: ownerUid)
        .snapshots();
  }

  @override
  Widget build(BuildContext context) {
    final workspaces = (desktop['workspaces'] as List<dynamic>? ?? const [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();
    final installedApplications =
        (desktop['installedApplications'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((entry) => entry.cast<String, dynamic>())
            .toList()
          ..sort(
            (a, b) => (a['name']?.toString() ?? '').compareTo(
              b['name']?.toString() ?? '',
            ),
          );
    final aiCompatibleApplications =
        (desktop['aiCompatibleApplications'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((entry) => entry.cast<String, dynamic>())
            .toList();
    final agentRuntimes =
        (desktop['agentRuntimes'] as List<dynamic>? ?? const [])
            .whereType<Map>()
            .map((entry) => entry.cast<String, dynamic>())
            .toList();
    final supportsCustomPaths = desktop['supportsCustomPaths'] == true;
    final effectiveWorkspaceId =
        selectedWorkspaceId ??
        (workspaces.isNotEmpty ? workspaces.first['id']?.toString() : null);
    final effectiveWorkspace = effectiveWorkspaceId == null
        ? null
        : workspaces.firstWhere(
            (workspace) => workspace['id']?.toString() == effectiveWorkspaceId,
            orElse: () => <String, dynamic>{},
          );
    final effectiveWorkspacePath = effectiveWorkspace?['path']?.toString() ?? '';
    final effectiveWorkspaceName =
        effectiveWorkspace?['name']?.toString() ?? 'workspace';

    return Scaffold(
      appBar: AppBar(title: const Text('Desktop tools')),
      body: SafeArea(
        child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: _socketStream(),
          builder: (context, snapshot) {
            final sockets =
                snapshot.data?.docs
                    .map((doc) => {'id': doc.id, ...doc.data()})
                    .where(
                      (socket) =>
                          socket['desktopDeviceId']?.toString() == desktopId,
                    )
                    .toList() ??
                const <Map<String, dynamic>>[];
            sockets.sort((a, b) {
              final aTime = a['updatedAt'] is Timestamp
                  ? (a['updatedAt'] as Timestamp)
                        .toDate()
                        .millisecondsSinceEpoch
                  : 0;
              final bTime = b['updatedAt'] is Timestamp
                  ? (b['updatedAt'] as Timestamp)
                        .toDate()
                        .millisecondsSinceEpoch
                  : 0;
              return bTime.compareTo(aTime);
            });

            return ListView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          desktop['name']?.toString() ?? 'Desktop',
                          style: const TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Everything advanced lives here now, so Home can stay focused on prompts and runs.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                      ],
                    ),
                  ),
                ),
                if (aiCompatibleApplications.isNotEmpty ||
                    agentRuntimes.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'AI editors + runtimes',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 8),
                          const Text(
                            'Pick an editor explicitly when you want the desktop to open a workspace, and see which runtimes are actually available on that machine.',
                            style: TextStyle(color: Color(0xFF9EB1C6)),
                          ),
                          if (agentRuntimes.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: agentRuntimes
                                  .map(
                                    (runtime) => _TagChip(
                                      label:
                                          '${runtime['name'] ?? 'Runtime'}${runtime['supportsTaskExecution'] == true ? ' • runnable' : ''}',
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                          if (aiCompatibleApplications.isNotEmpty) ...[
                            const SizedBox(height: 12),
                            Text(
                              effectiveWorkspacePath.isNotEmpty
                                  ? 'Open $effectiveWorkspaceName directly in a synced editor.'
                                  : 'Choose a workspace below to enable one-tap editor launches.',
                              style: const TextStyle(
                                color: Color(0xFF9EB1C6),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: aiCompatibleApplications
                                  .take(8)
                                  .map(
                                    (application) => FilledButton.tonalIcon(
                                      onPressed: effectiveWorkspacePath.isEmpty
                                          ? null
                                          : () => onOpenWorkspaceInApplication(
                                                application['integrationId']
                                                        ?.toString() ??
                                                    application['id']
                                                        ?.toString() ??
                                                    '',
                                                application['name']
                                                        ?.toString() ??
                                                    'Editor',
                                                application['path']
                                                    ?.toString(),
                                                effectiveWorkspacePath,
                                              ),
                                      icon: const Icon(
                                        Icons.open_in_new_rounded,
                                      ),
                                      label: Text(
                                        application['name']?.toString() ??
                                            'Editor',
                                      ),
                                    ),
                                  )
                                  .toList(),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: ValueListenableBuilder<TextEditingValue>(
                      valueListenable: appSearchController,
                      builder: (context, value, child) {
                        final query = value.text.trim().toLowerCase();
                        final filteredApplications = installedApplications
                            .where((app) {
                              if (query.isEmpty) {
                                return true;
                              }
                              final name =
                                  app['name']?.toString().toLowerCase() ?? '';
                              return name.contains(query);
                            })
                            .take(12)
                            .toList();
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Expanded(
                                  child: Text(
                                    'Launch applications',
                                    style: TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                ),
                                FilledButton.tonalIcon(
                                  onPressed: onRefreshApplications,
                                  icon: const Icon(Icons.refresh_rounded),
                                  label: const Text('Refresh'),
                                ),
                              ],
                            ),
                            const SizedBox(height: 8),
                            const Text(
                              'Search your desktop app list and launch one instantly.',
                              style: TextStyle(color: Color(0xFF9EB1C6)),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              children: [
                                Expanded(
                                  child: TextField(
                                    controller: appSearchController,
                                    textCapitalization:
                                        TextCapitalization.words,
                                    onTapOutside: (_) => FocusManager
                                        .instance
                                        .primaryFocus
                                        ?.unfocus(),
                                    decoration: const InputDecoration(
                                      labelText: 'Application',
                                      hintText: 'Safari, Spotify, VS Code',
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                FilledButton(
                                  onPressed: () => onLaunchApplication(
                                    appSearchController.text.trim(),
                                    null,
                                  ),
                                  child: const Text('Launch'),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            if (installedApplications.isEmpty)
                              const Text(
                                'DeskPilot has not synced this desktop app list yet. Tap Refresh to load it.',
                                style: TextStyle(color: Color(0xFF9EB1C6)),
                              )
                            else if (filteredApplications.isEmpty)
                              const Text(
                                'No synced app matches that search yet. You can still try the exact app name.',
                                style: TextStyle(color: Color(0xFF9EB1C6)),
                              )
                            else
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: filteredApplications
                                    .map(
                                      (app) => FilledButton.tonalIcon(
                                        onPressed: () => onLaunchApplication(
                                          app['name']?.toString() ?? '',
                                          app['path']?.toString(),
                                        ),
                                        icon: const Icon(
                                          Icons.open_in_new_rounded,
                                        ),
                                        label: Text(
                                          app['name']?.toString() ??
                                              'Application',
                                        ),
                                      ),
                                    )
                                    .toList(),
                              ),
                          ],
                        );
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Expanded(
                              child: Text(
                                'Dev server sockets',
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            SizedBox(
                              width: 88,
                              child: TextField(
                                controller: socketPortController,
                                keyboardType: TextInputType.number,
                                onTapOutside: (_) => FocusManager
                                    .instance
                                    .primaryFocus
                                    ?.unfocus(),
                                decoration: const InputDecoration(
                                  hintText: '3000',
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            FilledButton.tonal(
                              onPressed: onOpenSocket,
                              child: const Text('Open'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        if (sockets.isEmpty)
                          const Text(
                            'No socket is active right now.',
                            style: TextStyle(color: Color(0xFF9EB1C6)),
                          )
                        else
                          Column(
                            children: sockets.map((socket) {
                              final url = socket['url']?.toString() ?? '';
                              final isActive =
                                  socket['status']?.toString() == 'active';
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Container(
                                  padding: const EdgeInsets.all(14),
                                  decoration: BoxDecoration(
                                    color: const Color(0x181A3B52),
                                    borderRadius: BorderRadius.circular(18),
                                    border: Border.all(
                                      color: const Color(0x2238D7FF),
                                    ),
                                  ),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          _TagChip(
                                            label:
                                                socket['status']?.toString() ??
                                                'active',
                                          ),
                                          _TagChip(
                                            label:
                                                'Port ${socket['port'] ?? '-'}',
                                          ),
                                        ],
                                      ),
                                      if (url.isNotEmpty) ...[
                                        const SizedBox(height: 10),
                                        SelectableText(url),
                                      ],
                                      const SizedBox(height: 10),
                                      Wrap(
                                        spacing: 8,
                                        runSpacing: 8,
                                        children: [
                                          if (url.isNotEmpty)
                                            FilledButton.tonalIcon(
                                              onPressed: () =>
                                                  onCopySocketUrl(url),
                                              icon: const Icon(
                                                Icons.copy_rounded,
                                              ),
                                              label: const Text('Copy'),
                                            ),
                                          if (isActive)
                                            FilledButton.tonalIcon(
                                              onPressed: () =>
                                                  onCloseSocket(socket),
                                              icon: const Icon(
                                                Icons.stop_circle_outlined,
                                              ),
                                              label: const Text('Close'),
                                            ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),
                              );
                            }).toList(),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Workspace defaults',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'These settings shape how new prompts launch from Home.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                key: ValueKey(
                                  'tools-workspace-$effectiveWorkspaceId',
                                ),
                                initialValue: effectiveWorkspaceId,
                                decoration: const InputDecoration(
                                  labelText: 'Workspace',
                                ),
                                items: workspaces
                                    .map(
                                      (workspace) => DropdownMenuItem<String>(
                                        value: workspace['id']?.toString(),
                                        child: Text(
                                          workspace['name']?.toString() ??
                                              'Workspace',
                                        ),
                                      ),
                                    )
                                    .toList(),
                                onChanged: onWorkspaceChanged,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: DropdownButtonFormField<String>(
                                key: ValueKey('tools-sandbox-$selectedSandbox'),
                                initialValue: selectedSandbox,
                                decoration: const InputDecoration(
                                  labelText: 'Sandbox',
                                ),
                                items: const [
                                  DropdownMenuItem(
                                    value: 'read-only',
                                    child: Text('Read only'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'workspace-write',
                                    child: Text('Workspace write'),
                                  ),
                                  DropdownMenuItem(
                                    value: 'danger-full-access',
                                    child: Text('Danger full access'),
                                  ),
                                ],
                                onChanged: (value) {
                                  if (value != null) {
                                    onSandboxChanged(value);
                                  }
                                },
                              ),
                            ),
                          ],
                        ),
                        if (supportsCustomPaths) ...[
                          const SizedBox(height: 12),
                          TextField(
                            controller: customPathController,
                            onTapOutside: (_) =>
                                FocusManager.instance.primaryFocus?.unfocus(),
                            decoration: const InputDecoration(
                              labelText: 'Optional custom path',
                              hintText: '/Users/you/Desktop/project',
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ConsoleHeaderCard extends StatelessWidget {
  const _ConsoleHeaderCard({
    required this.email,
    required this.desktop,
    required this.desktopConnected,
    required this.desktops,
    required this.selectedDesktopId,
    required this.statusBanner,
    required this.runningCount,
    required this.needsAttentionCount,
    required this.onSelectedDesktop,
    required this.onOpenThreads,
    required this.onOpenRunning,
    required this.onOpenLive,
    required this.onOpenTools,
  });

  final String email;
  final Map<String, dynamic>? desktop;
  final bool desktopConnected;
  final List<Map<String, dynamic>> desktops;
  final String? selectedDesktopId;
  final String statusBanner;
  final int runningCount;
  final int needsAttentionCount;
  final ValueChanged<String?> onSelectedDesktop;
  final VoidCallback onOpenThreads;
  final VoidCallback onOpenRunning;
  final VoidCallback onOpenLive;
  final VoidCallback onOpenTools;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Connected desktop',
                        style: TextStyle(
                          color: Color(0xFF96E8FF),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        desktop == null
                            ? 'Waiting for your computer'
                            : desktop!['name']?.toString() ??
                                  'DeskPilot desktop',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        desktop == null
                            ? 'Sign into the desktop app with this same account and it will appear here automatically.'
                            : 'Signed in as $email. Start new prompts here, then keep working in the same conversation.',
                        style: const TextStyle(
                          color: Color(0xFF9EB1C6),
                          height: 1.4,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    _TagChip(label: desktopConnected ? 'Connected' : 'Offline'),
                    const SizedBox(height: 8),
                    _TagChip(label: '$runningCount running'),
                    const SizedBox(height: 8),
                    _TagChip(label: '$needsAttentionCount attention'),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (desktops.isEmpty)
              Text(
                'Signed in as $email',
                style: const TextStyle(color: Color(0xFF9EB1C6)),
              )
            else
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: desktops.map((entry) {
                    final desktopId = entry['id']?.toString();
                    final isSelected = desktopId == selectedDesktopId;
                    final isOnline = _desktopAppearsConnected(entry);
                    return Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        selected: isSelected,
                        label: Text(
                          '${entry['name']} ${isOnline ? '• live' : '• offline'}',
                        ),
                        onSelected: (_) => onSelectedDesktop(desktopId),
                      ),
                    );
                  }).toList(),
                ),
              ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  onPressed: onOpenThreads,
                  icon: const Icon(Icons.forum_rounded),
                  label: const Text('Chats'),
                ),
                FilledButton.tonalIcon(
                  onPressed: onOpenRunning,
                  icon: const Icon(Icons.run_circle_outlined),
                  label: const Text('Running'),
                ),
                FilledButton.tonalIcon(
                  onPressed: onOpenLive,
                  icon: const Icon(Icons.desktop_windows_rounded),
                  label: const Text('Live'),
                ),
                if (desktop != null)
                  FilledButton.tonalIcon(
                    onPressed: onOpenTools,
                    icon: const Icon(Icons.tune_rounded),
                    label: const Text('Tools'),
                  ),
              ],
            ),
            if (statusBanner.isNotEmpty) ...[
              const SizedBox(height: 12),
              Text(
                statusBanner,
                style: const TextStyle(color: Color(0xFFFFD4AE)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

bool _desktopAppearsConnected(Map<String, dynamic> desktop) {
  final appearsOnline =
      desktop['status']?.toString() == 'online' || desktop['online'] == true;
  if (!appearsOnline) {
    return false;
  }

  final dynamic lastSeenAt = desktop['lastSeenAt'];
  DateTime? timestamp;
  if (lastSeenAt is Timestamp) {
    timestamp = lastSeenAt.toDate();
  } else if (lastSeenAt is DateTime) {
    timestamp = lastSeenAt;
  } else if (lastSeenAt is String) {
    timestamp = DateTime.tryParse(lastSeenAt);
  }

  timestamp ??= () {
    final dynamic updatedAt = desktop['updatedAt'];
    if (updatedAt is Timestamp) {
      return updatedAt.toDate();
    }
    if (updatedAt is DateTime) {
      return updatedAt;
    }
    if (updatedAt is String) {
      return DateTime.tryParse(updatedAt);
    }
    return null;
  }();

  if (timestamp == null) {
    return false;
  }

  return timestamp.isAfter(DateTime.now().subtract(const Duration(minutes: 2)));
}

class _ConsoleTaskCard extends StatelessWidget {
  const _ConsoleTaskCard({
    required this.task,
    required this.onOpenDetails,
    required this.onOpenOnDesktop,
    required this.onOpenTerminal,
    required this.onApproveTask,
    required this.onDenyTask,
    required this.onCancelTask,
    required this.onContinueTask,
    required this.onDeleteTask,
  });

  final Map<String, dynamic> task;
  final VoidCallback onOpenDetails;
  final VoidCallback onOpenOnDesktop;
  final VoidCallback onOpenTerminal;
  final VoidCallback onApproveTask;
  final VoidCallback onDenyTask;
  final VoidCallback onCancelTask;
  final VoidCallback onContinueTask;
  final VoidCallback onDeleteTask;

  @override
  Widget build(BuildContext context) {
    final status = task['status']?.toString() ?? 'queued';
    final threadId = task['threadId']?.toString() ?? '';
    final agentRuntimeId = task['agentRuntimeId']?.toString() ?? '';
    final attachments = _normalizedMediaAttachments(task['mediaAttachments']);
    final replyToPrompt = task['replyToPrompt']?.toString().trim() ?? '';
    final finalMessage = task['finalMessage']?.toString().trim() ?? '';
    final approvalReason = task['approvalReason']?.toString().trim() ?? '';
    final errorMessage = task['error']?.toString().trim() ?? '';
    final queueReason = task['queueReason']?.toString().trim() ?? '';
    final summary = finalMessage.isNotEmpty
        ? finalMessage
        : approvalReason.isNotEmpty
        ? approvalReason
        : errorMessage.isNotEmpty
        ? errorMessage
        : queueReason.isNotEmpty
        ? queueReason
        : replyToPrompt;
    final canCancel = {
      'queued',
      'running',
      'waiting_approval',
    }.contains(status);
    final canDelete = {'completed', 'failed', 'cancelled'}.contains(status);
    final canReply =
        threadId.isNotEmpty ||
        {'queued', 'running', 'waiting_approval'}.contains(status);

    return InkWell(
      borderRadius: BorderRadius.circular(20),
      onTap: onOpenDetails,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            _TagChip(label: status),
                            if (agentRuntimeId.isNotEmpty)
                              _TagChip(label: agentRuntimeId),
                            if (threadId.isNotEmpty)
                              const _TagChip(label: 'Chat'),
                            if (attachments.isNotEmpty)
                              _TagChip(
                                label:
                                    '${attachments.length} media${attachments.length == 1 ? '' : 's'}',
                              ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(
                          task['prompt']?.toString() ?? '',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        if ((task['workspacePath']?.toString() ?? '')
                            .isNotEmpty) ...[
                          const SizedBox(height: 6),
                          Text(
                            task['workspacePath']?.toString() ?? '',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Color(0xFF9EB1C6)),
                          ),
                        ],
                      ],
                    ),
                  ),
                  PopupMenuButton<String>(
                    icon: const Icon(Icons.more_horiz_rounded),
                    onSelected: (value) {
                      switch (value) {
                        case 'terminal':
                          onOpenTerminal();
                          break;
                        case 'desktop':
                          onOpenOnDesktop();
                          break;
                        case 'approve':
                          onApproveTask();
                          break;
                        case 'reject':
                          onDenyTask();
                          break;
                        case 'stop':
                          onCancelTask();
                          break;
                        case 'delete':
                          onDeleteTask();
                          break;
                      }
                    },
                    itemBuilder: (context) => [
                      if (threadId.isNotEmpty)
                        const PopupMenuItem<String>(
                          value: 'terminal',
                          child: Text('Open terminal'),
                        ),
                      const PopupMenuItem<String>(
                        value: 'desktop',
                        child: Text('Open on desktop'),
                      ),
                      if (status == 'waiting_approval')
                        const PopupMenuItem<String>(
                          value: 'approve',
                          child: Text('Approve'),
                        ),
                      if (status == 'waiting_approval')
                        const PopupMenuItem<String>(
                          value: 'reject',
                          child: Text('Reject'),
                        ),
                      if (canCancel)
                        const PopupMenuItem<String>(
                          value: 'stop',
                          child: Text('Stop run'),
                        ),
                      if (canDelete)
                        const PopupMenuItem<String>(
                          value: 'delete',
                          child: Text('Delete run'),
                        ),
                    ],
                  ),
                ],
              ),
              if (summary.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text(
                  summary,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    color: errorMessage.isNotEmpty
                        ? const Color(0xFFFFBBC9)
                        : approvalReason.isNotEmpty
                        ? const Color(0xFFFFE0AE)
                        : const Color(0xFFB9EEFF),
                    height: 1.45,
                  ),
                ),
              ],
              if (replyToPrompt.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text(
                  'Replying to: $replyToPrompt',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Color(0xFF9EB1C6)),
                ),
              ],
              const SizedBox(height: 14),
              Row(
                children: [
                  FilledButton.tonalIcon(
                    onPressed: onOpenDetails,
                    icon: const Icon(Icons.chat_bubble_outline_rounded),
                    label: const Text('Open'),
                  ),
                  const SizedBox(width: 8),
                  if (canReply)
                    FilledButton.icon(
                      onPressed: onContinueTask,
                      icon: const Icon(Icons.reply_rounded),
                      label: Text(threadId.isNotEmpty ? 'Reply' : 'Queue'),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _TaskDetailScreen extends StatelessWidget {
  const _TaskDetailScreen({
    required this.initialTask,
    required this.taskStream,
    required this.linkedThread,
    required this.threadEventStreamBuilder,
    required this.onOpenThread,
    required this.onReply,
    required this.onSubmitInlineReply,
    required this.onOpenTerminal,
    required this.onOpenOnDesktop,
    required this.onOpenAttachments,
    required this.onApproveTask,
    required this.onDenyTask,
    required this.onCancelTask,
    required this.onDeleteTask,
  });

  final Map<String, dynamic> initialTask;
  final Stream<DocumentSnapshot<Map<String, dynamic>>>? taskStream;
  final Map<String, dynamic>? linkedThread;
  final Stream<QuerySnapshot<Map<String, dynamic>>>? Function(String? threadId)
  threadEventStreamBuilder;
  final ValueChanged<Map<String, dynamic>> onOpenThread;
  final ValueChanged<Map<String, dynamic>> onReply;
  final Future<void> Function(Map<String, dynamic> task, String prompt)
  onSubmitInlineReply;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;
  final ValueChanged<Map<String, dynamic>> onOpenOnDesktop;
  final ValueChanged<Map<String, dynamic>> onOpenAttachments;
  final ValueChanged<Map<String, dynamic>> onApproveTask;
  final ValueChanged<Map<String, dynamic>> onDenyTask;
  final ValueChanged<Map<String, dynamic>> onCancelTask;
  final ValueChanged<Map<String, dynamic>> onDeleteTask;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: taskStream,
      builder: (context, snapshot) {
        final task = {
          ...initialTask,
          ...?snapshot.data?.data(),
          'id': initialTask['id'],
        };
        final status = task['status']?.toString() ?? 'queued';
        final prompt = task['prompt']?.toString() ?? '';
        final workspacePath = task['workspacePath']?.toString() ?? '';
        final agentRuntimeId = task['agentRuntimeId']?.toString() ?? '';
        final threadId = task['threadId']?.toString() ?? '';
        final canReply =
            threadId.isNotEmpty ||
            {'queued', 'running', 'waiting_approval'}.contains(status);
        final canCancel = {
          'queued',
          'running',
          'waiting_approval',
        }.contains(status);
        final canDelete = {'completed', 'failed', 'cancelled'}.contains(status);
        final logs = (task['logs'] as List<dynamic>? ?? const [])
            .map((entry) => entry.toString())
            .join('\n');
        final finalMessage = task['finalMessage']?.toString() ?? '';
        final taskTimeline = _taskConversationTimeline(task);
        final logTimeline = _taskLogFallbackTimeline(logs, status: status);
        final previewTimeline = taskTimeline.isNotEmpty
            ? taskTimeline
            : logTimeline.isNotEmpty
            ? logTimeline
            : _syntheticTaskConversationTimeline(
                task,
                status: status,
                logs: logs,
              );
        final previewReply = finalMessage.trim().isNotEmpty
            ? finalMessage.trim()
            : previewTimeline.isNotEmpty
            ? previewTimeline.last['text']?.toString().trim() ?? ''
            : '';
        final replyTarget = task['replyToPrompt']?.toString() ?? '';
        final approvalReason = task['approvalReason']?.toString() ?? '';
        final taskError = task['error']?.toString() ?? '';
        final queueReason = task['queueReason']?.toString() ?? '';
        final mediaAttachments = _normalizedMediaAttachments(
          task['mediaAttachments'],
        );
        final effectiveLinkedThread =
            linkedThread != null &&
                linkedThread!['id']?.toString() == threadId &&
                threadId.isNotEmpty
            ? linkedThread
            : null;

        return Scaffold(
          appBar: AppBar(title: const Text('Prompt run')),
          body: SafeArea(
            child: ListView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            _TagChip(label: status),
                            if (agentRuntimeId.isNotEmpty)
                              _TagChip(label: agentRuntimeId),
                            _TagChip(
                              label:
                                  task['sandboxMode']?.toString() ??
                                  'workspace-write',
                            ),
                            if (threadId.isNotEmpty)
                              _TagChip(label: 'Linked thread'),
                          ],
                        ),
                        const SizedBox(height: 12),
                        Text(
                          prompt,
                          style: const TextStyle(
                            fontSize: 24,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        if (workspacePath.isNotEmpty) ...[
                          const SizedBox(height: 10),
                          Text(
                            workspacePath,
                            style: const TextStyle(color: Color(0xFF9EB1C6)),
                          ),
                        ],
                        const SizedBox(height: 14),
                        const Text(
                          'Use this run as the hub for reading the answer, replying into the same Codex thread, and attaching desktop tools like terminal and emulators.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Expanded(
                              child: Text(
                                'Conversation',
                                style: TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            FilledButton.tonalIcon(
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => _TaskConversationScreen(
                                      task: task,
                                      taskStream: taskStream,
                                      threadEventStreamBuilder:
                                          threadEventStreamBuilder,
                                      onReply: onReply,
                                      onSubmitInlineReply: onSubmitInlineReply,
                                      onOpenThread: onOpenThread,
                                      onOpenTerminal: onOpenTerminal,
                                    ),
                                  ),
                                );
                              },
                              icon: const Icon(Icons.open_in_full_rounded),
                              label: const Text('Full screen'),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        const Text(
                          'Read the latest answer as a chat, then jump straight into a reply without digging through the rest of the run detail.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                        ),
                        if (replyTarget.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          _QuotedReplyPreview(
                            title: 'Reply target',
                            body: replyTarget,
                            color: const Color(0xFFFFE0AE),
                            maxHeight: 92,
                          ),
                        ],
                        const SizedBox(height: 14),
                        _TaskConversationBubble(
                          title: 'You asked',
                          body: prompt,
                          role: _TaskConversationRole.user,
                          maxLines: 4,
                        ),
                        const SizedBox(height: 10),
                        if (previewReply.isNotEmpty)
                          _TaskConversationBubble(
                            title: finalMessage.trim().isNotEmpty
                                ? 'Assistant reply'
                                : 'Live run feed',
                            body: previewReply,
                            role: finalMessage.trim().isNotEmpty
                                ? _TaskConversationRole.assistant
                                : _TaskConversationRole.system,
                            maxLines: 7,
                            footer: Align(
                              alignment: Alignment.centerLeft,
                              child: FilledButton.tonalIcon(
                                onPressed: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => _TaskConversationScreen(
                                        task: task,
                                        taskStream: taskStream,
                                        threadEventStreamBuilder:
                                            threadEventStreamBuilder,
                                        onReply: onReply,
                                        onSubmitInlineReply:
                                            onSubmitInlineReply,
                                        onOpenThread: onOpenThread,
                                        onOpenTerminal: onOpenTerminal,
                                      ),
                                    ),
                                  );
                                },
                                icon: const Icon(Icons.chat_bubble_outline),
                                label: const Text('Read and reply'),
                              ),
                            ),
                          )
                        else
                          _TaskConversationBubble(
                            title: 'Live run feed',
                            body:
                                'DeskPilot is connecting this run to the live Codex transcript. Open full screen to keep reading and reply in the same thread.',
                            role: _TaskConversationRole.system,
                            maxLines: 5,
                          ),
                        if (approvalReason.trim().isNotEmpty) ...[
                          const SizedBox(height: 10),
                          _TaskConversationBubble(
                            title: 'Approval required',
                            body: approvalReason,
                            role: _TaskConversationRole.system,
                            maxLines: 4,
                          ),
                        ],
                        if (queueReason.trim().isNotEmpty) ...[
                          const SizedBox(height: 10),
                          _TaskConversationBubble(
                            title: 'Queued behind another run',
                            body: queueReason,
                            role: _TaskConversationRole.system,
                            maxLines: 4,
                          ),
                        ],
                        if (taskError.trim().isNotEmpty) ...[
                          const SizedBox(height: 10),
                          _TaskConversationBubble(
                            title: 'Task error',
                            body: taskError,
                            role: _TaskConversationRole.error,
                            maxLines: 4,
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Quick actions',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            if (canReply)
                              FilledButton.tonalIcon(
                                onPressed: () {
                                  onReply(task);
                                },
                                icon: const Icon(Icons.reply_rounded),
                                label: Text(
                                  threadId.isNotEmpty
                                      ? 'Reply'
                                      : 'Reply when ready',
                                ),
                              ),
                            FilledButton.tonalIcon(
                              onPressed: () => onOpenTerminal(task),
                              icon: const Icon(Icons.terminal_rounded),
                              label: const Text('Terminal'),
                            ),
                            if (threadId.isNotEmpty)
                              FilledButton.tonalIcon(
                                onPressed: () => onOpenThread(task),
                                icon: const Icon(Icons.forum_rounded),
                                label: const Text('Thread'),
                              ),
                            FilledButton.tonalIcon(
                              onPressed: () => onOpenAttachments(task),
                              icon: const Icon(Icons.desktop_windows_rounded),
                              label: const Text('Live + emulators'),
                            ),
                            FilledButton.tonalIcon(
                              onPressed: () => onOpenOnDesktop(task),
                              icon: const Icon(Icons.folder_open_rounded),
                              label: const Text('Desktop'),
                            ),
                            if (status == 'waiting_approval')
                              FilledButton.icon(
                                onPressed: () => onApproveTask(task),
                                icon: const Icon(
                                  Icons.check_circle_outline_rounded,
                                ),
                                label: const Text('Approve'),
                              ),
                            if (status == 'waiting_approval')
                              FilledButton.tonalIcon(
                                onPressed: () => onDenyTask(task),
                                icon: const Icon(Icons.close_rounded),
                                label: const Text('Reject'),
                              ),
                            if (canCancel)
                              FilledButton.tonalIcon(
                                onPressed: () => onCancelTask(task),
                                icon: const Icon(Icons.stop_circle_outlined),
                                label: const Text('Stop'),
                              ),
                            if (canDelete)
                              FilledButton.tonalIcon(
                                onPressed: () => onDeleteTask(task),
                                icon: const Icon(Icons.delete_outline_rounded),
                                label: const Text('Delete'),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                if (mediaAttachments.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: _PromptMediaSection(
                        title: 'Media attachments',
                        subtitle:
                            'These files were attached to this run when DeskPilot queued it on the desktop.',
                        attachments: mediaAttachments,
                      ),
                    ),
                  ),
                ],
                if (threadId.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(18),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              const Expanded(
                                child: Text(
                                  'Linked Codex thread',
                                  style: TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w800,
                                  ),
                                ),
                              ),
                              FilledButton.tonalIcon(
                                onPressed: () => onOpenThread(task),
                                icon: const Icon(Icons.open_in_new_rounded),
                                label: const Text('Open'),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            effectiveLinkedThread?['title']?.toString() ??
                                threadId,
                            style: const TextStyle(
                              color: Color(0xFF9EB1C6),
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 12),
                          StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
                            stream: threadEventStreamBuilder(threadId),
                            builder: (context, eventSnapshot) {
                              final events =
                                  eventSnapshot.data?.docs
                                      .map(
                                        (doc) => {'id': doc.id, ...doc.data()},
                                      )
                                      .toList() ??
                                  const <Map<String, dynamic>>[];
                              final previewSource = events.isNotEmpty
                                  ? events
                                  : effectiveLinkedThread != null
                                  ? _threadSummaryFallbackTimeline(
                                      effectiveLinkedThread,
                                    )
                                  : _syntheticTaskConversationTimeline(
                                      task,
                                      status: status,
                                      logs: logs,
                                    );

                              final preview = previewSource.length > 4
                                  ? previewSource.sublist(
                                      previewSource.length - 4,
                                    )
                                  : previewSource;
                              return Column(
                                children: preview
                                    .map(
                                      (event) => Padding(
                                        padding: const EdgeInsets.only(
                                          bottom: 10,
                                        ),
                                        child: _ThreadTranscriptBubble(
                                          event: event,
                                        ),
                                      ),
                                    )
                                    .toList(),
                              );
                            },
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
                if (logs.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  _LiveConsolePanel(logs: logs),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

class _TaskConversationScreen extends StatefulWidget {
  const _TaskConversationScreen({
    required this.task,
    required this.taskStream,
    required this.threadEventStreamBuilder,
    required this.onReply,
    required this.onSubmitInlineReply,
    required this.onOpenThread,
    required this.onOpenTerminal,
  });

  final Map<String, dynamic> task;
  final Stream<DocumentSnapshot<Map<String, dynamic>>>? taskStream;
  final Stream<QuerySnapshot<Map<String, dynamic>>>? Function(String? threadId)
  threadEventStreamBuilder;
  final ValueChanged<Map<String, dynamic>> onReply;
  final Future<void> Function(Map<String, dynamic> task, String prompt)
  onSubmitInlineReply;
  final ValueChanged<Map<String, dynamic>> onOpenThread;
  final ValueChanged<Map<String, dynamic>> onOpenTerminal;

  @override
  State<_TaskConversationScreen> createState() =>
      _TaskConversationScreenState();
}

class _TaskConversationScreenState extends State<_TaskConversationScreen> {
  late final TextEditingController _replyController;
  late final FocusNode _replyFocusNode;
  late final ScrollController _conversationScrollController;
  bool _isSendingReply = false;
  String _lastConversationSignature = '';

  @override
  void initState() {
    super.initState();
    _replyController = TextEditingController();
    _replyFocusNode = FocusNode();
    _conversationScrollController = ScrollController();
    _replyFocusNode.addListener(_handleReplyFocusChange);
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => _scrollToLatestMessage(),
    );
  }

  @override
  void dispose() {
    _replyFocusNode.removeListener(_handleReplyFocusChange);
    _replyController.dispose();
    _replyFocusNode.dispose();
    _conversationScrollController.dispose();
    super.dispose();
  }

  void _handleReplyFocusChange() {
    if (_replyFocusNode.hasFocus) {
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _scrollToLatestMessage(animated: true),
      );
    }
  }

  @override
  void didUpdateWidget(covariant _TaskConversationScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    final signature = _conversationSignature(widget.task);
    if (signature != _lastConversationSignature) {
      _lastConversationSignature = signature;
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => _scrollToLatestMessage(animated: true),
      );
    }
  }

  String _conversationSignature(Map<String, dynamic> task) {
    final timeline = _taskConversationTimeline(task);
    final logs = (task['logs'] as List<dynamic>? ?? const [])
        .map((entry) => entry.toString().trim())
        .where((line) => line.isNotEmpty)
        .toList();
    final finalMessage = task['finalMessage']?.toString().trim() ?? '';
    final status = task['status']?.toString().trim() ?? '';
    return '${timeline.length}|${logs.length}|$status|$finalMessage';
  }

  String _conversationSignatureFromTimeline(
    Map<String, dynamic> task,
    List<Map<String, dynamic>> timeline,
  ) {
    final logs = (task['logs'] as List<dynamic>? ?? const [])
        .map((entry) => entry.toString().trim())
        .where((line) => line.isNotEmpty)
        .toList();
    final status = task['status']?.toString().trim() ?? '';
    final tail = timeline.isNotEmpty
        ? '${timeline.last['role']}:${timeline.last['text']}'.trim()
        : '';
    return '${timeline.length}|${logs.length}|$status|$tail';
  }

  void _scrollToLatestMessage({bool animated = false}) {
    if (!_conversationScrollController.hasClients) {
      return;
    }
    final position = _conversationScrollController.position.maxScrollExtent;
    if (animated) {
      _conversationScrollController.animateTo(
        position,
        duration: const Duration(milliseconds: 220),
        curve: Curves.easeOut,
      );
      return;
    }
    _conversationScrollController.jumpTo(position);
  }

  Future<void> _submitInlineReply(Map<String, dynamic> task) async {
    final prompt = _replyController.text.trim();
    if (prompt.isEmpty || _isSendingReply) {
      return;
    }

    setState(() => _isSendingReply = true);
    try {
      await widget.onSubmitInlineReply(task, prompt);
      if (!mounted) {
        return;
      }
      _replyController.clear();
      _replyFocusNode.unfocus();
    } finally {
      if (mounted) {
        setState(() => _isSendingReply = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: widget.taskStream,
      builder: (context, snapshot) {
        final task = {
          ...widget.task,
          ...?snapshot.data?.data(),
          'id': widget.task['id'],
        };
        final status = task['status']?.toString() ?? 'queued';
        final prompt = task['prompt']?.toString() ?? '';
        final replyTarget = task['replyToPrompt']?.toString() ?? '';
        final finalMessage = task['finalMessage']?.toString() ?? '';
        final approvalReason = task['approvalReason']?.toString() ?? '';
        final taskError = task['error']?.toString() ?? '';
        final threadId = task['threadId']?.toString() ?? '';
        final title = prompt.trim().isNotEmpty ? prompt.trim() : 'Prompt run';
        final logs = (task['logs'] as List<dynamic>? ?? const [])
            .map((entry) => entry.toString())
            .where((line) => line.trim().isNotEmpty)
            .join('\n');
        final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
        final safeBottom = MediaQuery.paddingOf(context).bottom;
        final keyboardVisible = bottomInset > 0;
        final taskTimeline = _taskConversationTimeline(task);
        final logTimeline = _taskLogFallbackTimeline(logs, status: status);

        return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
          stream: _relatedReplyTaskStream(task),
          builder: (context, replyTaskSnapshot) {
            final replyTasks =
                replyTaskSnapshot.data?.docs
                    .map((doc) => {'id': doc.id, ...doc.data()})
                    .toList() ??
                const <Map<String, dynamic>>[];

            return StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: threadId.isNotEmpty
                  ? widget.threadEventStreamBuilder(threadId)
                  : null,
              builder: (context, threadSnapshot) {
                final threadTimeline =
                    threadSnapshot.data?.docs
                        .map((doc) => {'id': doc.id, ...doc.data()})
                        .toList() ??
                    const <Map<String, dynamic>>[];
                final syntheticTimeline = _syntheticTaskConversationTimeline(
                  task,
                  status: status,
                  logs: logs,
                );
                final useThreadTimeline = threadTimeline.isNotEmpty;
                final baseTimeline = useThreadTimeline
                    ? threadTimeline
                    : taskTimeline.isNotEmpty
                    ? taskTimeline
                    : logTimeline.isNotEmpty
                    ? logTimeline
                    : syntheticTimeline;
                final visibleTimeline = [
                  ...baseTimeline,
                  ..._supplementalReplyTimeline(
                    rootTask: task,
                    baseTimeline: baseTimeline,
                    replyTasks: replyTasks,
                  ),
                ];
                final replyContextTimeline = visibleTimeline.isNotEmpty
                    ? visibleTimeline
                    : useThreadTimeline
                    ? threadTimeline
                    : taskTimeline;
                final replyContext = [
                  if (replyContextTimeline.isNotEmpty)
                    ...replyContextTimeline.reversed
                        .map((event) => event['text']?.toString().trim() ?? '')
                        .where((value) => value.isNotEmpty)
                        .take(1),
                  if (finalMessage.trim().isNotEmpty) finalMessage.trim(),
                  if (replyTarget.trim().isNotEmpty) replyTarget.trim(),
                  if (prompt.trim().isNotEmpty) prompt.trim(),
                ].firstWhere((value) => value.isNotEmpty, orElse: () => '');
                final conversationSignature =
                    _conversationSignatureFromTimeline(task, visibleTimeline);
                if (conversationSignature != _lastConversationSignature) {
                  _lastConversationSignature = conversationSignature;
                  WidgetsBinding.instance.addPostFrameCallback(
                    (_) => _scrollToLatestMessage(animated: true),
                  );
                }

                return Scaffold(
                  appBar: AppBar(
                    title: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text('Assistant reply'),
                        Text(
                          threadId.isNotEmpty
                              ? 'Continue the same Codex thread'
                              : 'Run conversation',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFF8DA5BC),
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                    actions: [
                      if (keyboardVisible)
                        IconButton(
                          onPressed: () =>
                              FocusManager.instance.primaryFocus?.unfocus(),
                          icon: const Icon(Icons.keyboard_hide_rounded),
                          tooltip: 'Hide keyboard',
                        ),
                      if (threadId.isNotEmpty)
                        IconButton(
                          onPressed: () => widget.onOpenThread(task),
                          icon: const Icon(Icons.forum_rounded),
                          tooltip: 'Open thread',
                        ),
                    ],
                  ),
                  body: SafeArea(
                    bottom: false,
                    child: Column(
                      children: [
                        Expanded(
                          child: ListView(
                            controller: _conversationScrollController,
                            keyboardDismissBehavior:
                                ScrollViewKeyboardDismissBehavior.onDrag,
                            padding: EdgeInsets.fromLTRB(
                              16,
                              14,
                              16,
                              keyboardVisible ? 12 : 18,
                            ),
                            children: [
                              Center(
                                child: Wrap(
                                  spacing: 8,
                                  runSpacing: 8,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    _TagChip(label: status),
                                    if (threadId.isNotEmpty)
                                      const _TagChip(label: 'Linked thread'),
                                  ],
                                ),
                              ),
                              const SizedBox(height: 12),
                              Align(
                                alignment: Alignment.center,
                                child: ConstrainedBox(
                                  constraints: const BoxConstraints(
                                    maxWidth: 520,
                                  ),
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 14,
                                      vertical: 10,
                                    ),
                                    decoration: BoxDecoration(
                                      color: const Color(0x151A3B52),
                                      borderRadius: BorderRadius.circular(16),
                                      border: Border.all(
                                        color: const Color(0x1F38D7FF),
                                      ),
                                    ),
                                    child: Text(
                                      title,
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: Color(0xFFB9CAD8),
                                        fontSize: 13,
                                        height: 1.35,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 16),
                              if (!useThreadTimeline) ...[
                                _TaskConversationBubble(
                                  title: 'You',
                                  body: prompt,
                                  role: _TaskConversationRole.user,
                                ),
                                const SizedBox(height: 12),
                              ],
                              if (approvalReason.trim().isNotEmpty) ...[
                                _TaskConversationBubble(
                                  title: 'Approval required',
                                  body: approvalReason,
                                  role: _TaskConversationRole.system,
                                ),
                                const SizedBox(height: 12),
                              ],
                              if (taskError.trim().isNotEmpty) ...[
                                _TaskConversationBubble(
                                  title: 'Task error',
                                  body: taskError,
                                  role: _TaskConversationRole.error,
                                ),
                                const SizedBox(height: 12),
                              ],
                              ...visibleTimeline.map(
                                (event) => Padding(
                                  padding: const EdgeInsets.only(bottom: 12),
                                  child: _ThreadTranscriptBubble(event: event),
                                ),
                              ),
                              if (logs.trim().isNotEmpty) ...[
                                const SizedBox(height: 6),
                                _LiveConsolePanel(logs: logs),
                              ],
                            ],
                          ),
                        ),
                        Container(
                          width: double.infinity,
                          padding: EdgeInsets.fromLTRB(
                            12,
                            10,
                            12,
                            keyboardVisible ? 10 : safeBottom + 10,
                          ),
                          decoration: const BoxDecoration(
                            color: Color(0xFF06111B),
                            border: Border(
                              top: BorderSide(color: Color(0x2238D7FF)),
                            ),
                          ),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (replyContext.isNotEmpty)
                                _ConversationReplyStrip(
                                  body: replyContext,
                                  color:
                                      useThreadTimeline ||
                                          finalMessage.trim().isNotEmpty
                                      ? const Color(0xFFB9EEFF)
                                      : const Color(0xFFFFE0AE),
                                  maxHeight: keyboardVisible ? 108 : 138,
                                ),
                              if (replyContext.isNotEmpty)
                                const SizedBox(height: 10),
                              Container(
                                decoration: BoxDecoration(
                                  color: const Color(0x181A3B52),
                                  borderRadius: BorderRadius.circular(22),
                                  border: Border.all(
                                    color: const Color(0x2238D7FF),
                                  ),
                                ),
                                padding: const EdgeInsets.fromLTRB(
                                  14,
                                  12,
                                  12,
                                  12,
                                ),
                                child: Column(
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    Row(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.end,
                                      children: [
                                        Expanded(
                                          child: TextField(
                                            controller: _replyController,
                                            focusNode: _replyFocusNode,
                                            minLines: 1,
                                            maxLines: 5,
                                            textCapitalization:
                                                TextCapitalization.sentences,
                                            textInputAction:
                                                TextInputAction.newline,
                                            onTapOutside: (_) => FocusManager
                                                .instance
                                                .primaryFocus
                                                ?.unfocus(),
                                            decoration: const InputDecoration(
                                              isCollapsed: true,
                                              border: InputBorder.none,
                                              hintText:
                                                  'Message Codex in this thread',
                                            ),
                                          ),
                                        ),
                                        const SizedBox(width: 10),
                                        FilledButton(
                                          onPressed: _isSendingReply
                                              ? null
                                              : () => _submitInlineReply(task),
                                          style: FilledButton.styleFrom(
                                            minimumSize: const Size(56, 48),
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 18,
                                              vertical: 14,
                                            ),
                                          ),
                                          onLongPress: () {
                                            FocusManager.instance.primaryFocus
                                                ?.unfocus();
                                          },
                                          child: _isSendingReply
                                              ? const SizedBox(
                                                  width: 18,
                                                  height: 18,
                                                  child:
                                                      CircularProgressIndicator(
                                                        strokeWidth: 2,
                                                      ),
                                                )
                                              : const Icon(Icons.send_rounded),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    Wrap(
                                      spacing: 4,
                                      runSpacing: 4,
                                      alignment: WrapAlignment.spaceBetween,
                                      children: [
                                        TextButton.icon(
                                          onPressed: () =>
                                              widget.onOpenTerminal(task),
                                          icon: const Icon(
                                            Icons.terminal_rounded,
                                            size: 18,
                                          ),
                                          label: const Text('Terminal'),
                                        ),
                                        if (threadId.isNotEmpty)
                                          TextButton.icon(
                                            onPressed: () =>
                                                widget.onOpenThread(task),
                                            icon: const Icon(
                                              Icons.forum_rounded,
                                              size: 18,
                                            ),
                                            label: const Text('Thread'),
                                          ),
                                        TextButton.icon(
                                          onPressed: () {
                                            widget.onReply(task);
                                            Navigator.of(context).pop();
                                          },
                                          icon: const Icon(
                                            Icons.open_in_new_rounded,
                                            size: 18,
                                          ),
                                          label: const Text('Console'),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              },
            );
          },
        );
      },
    );
  }
}

class _TaskAttachmentsScreen extends StatelessWidget {
  const _TaskAttachmentsScreen({
    required this.task,
    required this.desktopStream,
    required this.emulatorSessionsStream,
    required this.emulatorTextController,
    required this.onStartDesktopStream,
    required this.onRefreshDesktopStream,
    required this.onStopDesktopStream,
    required this.onRefreshTargets,
    required this.onStartSession,
    required this.onStopSession,
    required this.onOpenSession,
    required this.onSendControl,
  });

  final Map<String, dynamic> task;
  final Stream<DocumentSnapshot<Map<String, dynamic>>>? desktopStream;
  final Stream<QuerySnapshot<Map<String, dynamic>>>? emulatorSessionsStream;
  final TextEditingController emulatorTextController;
  final VoidCallback onStartDesktopStream;
  final VoidCallback onRefreshDesktopStream;
  final VoidCallback onStopDesktopStream;
  final VoidCallback onRefreshTargets;
  final ValueChanged<Map<String, dynamic>> onStartSession;
  final ValueChanged<Map<String, dynamic>> onStopSession;
  final ValueChanged<Map<String, dynamic>> onOpenSession;
  final Future<void> Function({
    String? desktopId,
    required String sessionId,
    required String controlType,
    double? x,
    double? y,
    String? key,
    String? text,
  })
  onSendControl;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<DocumentSnapshot<Map<String, dynamic>>>(
      stream: desktopStream,
      builder: (context, desktopSnapshot) {
        final desktop = desktopSnapshot.data?.data();
        final desktopId = desktopSnapshot.data?.id;
        final desktopData = <String, dynamic>{...?desktop};
        if (desktopId != null) {
          desktopData['id'] = desktopId;
        }
        final emulatorTargets =
            (desktopData['emulatorTargets'] as List<dynamic>? ?? const [])
                .whereType<Map>()
                .map((entry) => entry.cast<String, dynamic>())
                .toList();
        final desktopLiveStream = (desktopData['desktopLiveStream'] as Map?)
            ?.cast<String, dynamic>();

        return Scaffold(
          appBar: AppBar(title: const Text('Task attachments')),
          body: SafeArea(
            child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
              stream: emulatorSessionsStream,
              builder: (context, emulatorSnapshot) {
                final emulatorSessions =
                    emulatorSnapshot.data?.docs
                        .map((doc) => {'id': doc.id, ...doc.data()})
                        .toList() ??
                    const <Map<String, dynamic>>[];
                emulatorSessions.sort((a, b) {
                  final aTime = a['updatedAt'] is Timestamp
                      ? (a['updatedAt'] as Timestamp)
                            .toDate()
                            .millisecondsSinceEpoch
                      : 0;
                  final bTime = b['updatedAt'] is Timestamp
                      ? (b['updatedAt'] as Timestamp)
                            .toDate()
                            .millisecondsSinceEpoch
                      : 0;
                  return bTime.compareTo(aTime);
                });

                return ListView(
                  keyboardDismissBehavior:
                      ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              task['prompt']?.toString() ?? 'Prompt run',
                              style: const TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Text(
                              desktopData['name']?.toString() ??
                                  'Desktop connection',
                              style: const TextStyle(color: Color(0xFF9EB1C6)),
                            ),
                            const SizedBox(height: 12),
                            const Text(
                              'Use this page to attach live desktop preview and emulator controls to the same desktop that owns this prompt run.',
                              style: TextStyle(color: Color(0xFF9EB1C6)),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    _DesktopLiveStreamCard(
                      stream: desktopLiveStream,
                      onStart: onStartDesktopStream,
                      onRefresh: onRefreshDesktopStream,
                      onStop: onStopDesktopStream,
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'Available emulator targets',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Align(
                      alignment: Alignment.centerRight,
                      child: FilledButton.tonalIcon(
                        onPressed: onRefreshTargets,
                        icon: const Icon(Icons.refresh_rounded),
                        label: const Text('Refresh targets'),
                      ),
                    ),
                    const SizedBox(height: 10),
                    if (emulatorTargets.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(18),
                          child: Text(
                            'No Android emulator or iOS simulator is available on this desktop right now.',
                          ),
                        ),
                      )
                    else
                      ...emulatorTargets.map(
                        (target) => Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: Card(
                            child: Padding(
                              padding: const EdgeInsets.all(18),
                              child: Row(
                                children: [
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          target['name']?.toString() ??
                                              'Emulator',
                                          style: const TextStyle(
                                            fontSize: 18,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Wrap(
                                          spacing: 8,
                                          runSpacing: 8,
                                          children: [
                                            _TagChip(
                                              label:
                                                  target['platform']
                                                      ?.toString() ??
                                                  'emulator',
                                            ),
                                            _TagChip(
                                              label:
                                                  target['state']?.toString() ??
                                                  'Unknown',
                                            ),
                                            _TagChip(
                                              label:
                                                  target['supportsTouch'] ==
                                                      true
                                                  ? 'Controllable'
                                                  : 'Preview only',
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(width: 12),
                                  FilledButton(
                                    onPressed: () => onStartSession(target),
                                    child: const Text('Start'),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    const SizedBox(height: 16),
                    Text(
                      'Live sessions',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 10),
                    if (emulatorSessions.isEmpty)
                      const Card(
                        child: Padding(
                          padding: EdgeInsets.all(18),
                          child: Text(
                            'Start a target above and its live preview will appear here.',
                          ),
                        ),
                      )
                    else
                      ...emulatorSessions.map(
                        (session) => Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: _EmulatorSessionCard(
                            session: session,
                            emulatorTextController: emulatorTextController,
                            onStop: () => onStopSession(session),
                            onOpenFullscreen: () => onOpenSession(session),
                            onTapFrame: (x, y) => onSendControl(
                              desktopId: desktopId,
                              sessionId: session['id']?.toString() ?? '',
                              controlType: 'tap',
                              x: x,
                              y: y,
                            ),
                            onSendKey: (key) => onSendControl(
                              desktopId: desktopId,
                              sessionId: session['id']?.toString() ?? '',
                              controlType: 'key',
                              key: key,
                            ),
                            onSendText: (text) => onSendControl(
                              desktopId: desktopId,
                              sessionId: session['id']?.toString() ?? '',
                              controlType: 'text',
                              text: text,
                            ),
                            onRefresh: () => onSendControl(
                              desktopId: desktopId,
                              sessionId: session['id']?.toString() ?? '',
                              controlType: 'refresh',
                            ),
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ),
        );
      },
    );
  }
}

class _EmulatorsTab extends StatelessWidget {
  const _EmulatorsTab({
    required this.desktop,
    required this.desktopLiveStream,
    required this.emulatorTargets,
    required this.emulatorSessions,
    required this.emulatorTextController,
    required this.onStartDesktopStream,
    required this.onRefreshDesktopStream,
    required this.onStopDesktopStream,
    required this.onRefreshTargets,
    required this.onStartSession,
    required this.onStopSession,
    required this.onOpenSession,
    required this.onSendControl,
  });

  final Map<String, dynamic>? desktop;
  final Map<String, dynamic>? desktopLiveStream;
  final List<Map<String, dynamic>> emulatorTargets;
  final List<Map<String, dynamic>> emulatorSessions;
  final TextEditingController emulatorTextController;
  final VoidCallback onStartDesktopStream;
  final VoidCallback onRefreshDesktopStream;
  final VoidCallback onStopDesktopStream;
  final VoidCallback onRefreshTargets;
  final ValueChanged<Map<String, dynamic>> onStartSession;
  final ValueChanged<Map<String, dynamic>> onStopSession;
  final ValueChanged<Map<String, dynamic>> onOpenSession;
  final Future<void> Function({
    String? desktopId,
    required String sessionId,
    required String controlType,
    double? x,
    double? y,
    String? key,
    String? text,
  })
  onSendControl;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final activeSessions = emulatorSessions
        .where((session) => session['status']?.toString() == 'active')
        .toList();
    final recentSessions = emulatorSessions
        .where((session) => session['status']?.toString() != 'active')
        .toList();
    if (desktop == null) {
      return ListView(
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset + 24),
        children: const [
          Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text('Choose a desktop first to stream an emulator.'),
            ),
          ),
        ],
      );
    }

    return ListView(
      keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset + 24),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Live view on ${desktop!['name']}',
                        style: const TextStyle(
                          fontSize: 22,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                const Text(
                  'Watch the desktop here, then jump into any running emulator session below. Android emulator sessions support tap, key, and text input from this controller.',
                  style: TextStyle(color: Color(0xFF9EB1C6)),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          activeSessions.isEmpty
              ? 'Running emulators'
              : 'Running emulators (${activeSessions.length})',
          style: Theme.of(
            context,
          ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 10),
        if (activeSessions.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text(
                'No emulator is streaming right now. Start one below and it will appear here immediately.',
              ),
            ),
          )
        else
          ...activeSessions.map(
            (session) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _EmulatorSessionCard(
                session: session,
                emulatorTextController: emulatorTextController,
                onStop: () => onStopSession(session),
                onOpenFullscreen: () => onOpenSession(session),
                onTapFrame: (x, y) => onSendControl(
                  desktopId: desktop?['id']?.toString(),
                  sessionId: session['id']?.toString() ?? '',
                  controlType: 'tap',
                  x: x,
                  y: y,
                ),
                onSendKey: (key) => onSendControl(
                  desktopId: desktop?['id']?.toString(),
                  sessionId: session['id']?.toString() ?? '',
                  controlType: 'key',
                  key: key,
                ),
                onSendText: (text) => onSendControl(
                  desktopId: desktop?['id']?.toString(),
                  sessionId: session['id']?.toString() ?? '',
                  controlType: 'text',
                  text: text,
                ),
                onRefresh: () => onSendControl(
                  desktopId: desktop?['id']?.toString(),
                  sessionId: session['id']?.toString() ?? '',
                  controlType: 'refresh',
                ),
              ),
            ),
          ),
        const SizedBox(height: 16),
        _DesktopLiveStreamCard(
          stream: desktopLiveStream,
          onStart: onStartDesktopStream,
          onRefresh: onRefreshDesktopStream,
          onStop: onStopDesktopStream,
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: Text(
                'Available targets',
                style: Theme.of(
                  context,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
              ),
            ),
            FilledButton.tonalIcon(
              onPressed: onRefreshTargets,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Refresh targets'),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (emulatorTargets.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(18),
              child: Text(
                'No Android emulator or iOS simulator is available on this desktop right now.',
              ),
            ),
          )
        else
          ...emulatorTargets.map(
            (target) => Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              target['name']?.toString() ?? 'Emulator',
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _TagChip(
                                  label:
                                      target['platform']?.toString() ??
                                      'emulator',
                                ),
                                _TagChip(
                                  label:
                                      target['state']?.toString() ?? 'Unknown',
                                ),
                                _TagChip(
                                  label: target['supportsTouch'] == true
                                      ? 'Controllable'
                                      : 'Preview only',
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Builder(
                        builder: (context) {
                          final runningSession = activeSessions
                              .where(
                                (session) =>
                                    session['targetId']?.toString() ==
                                        target['id']?.toString() &&
                                    session['platform']?.toString() ==
                                        target['platform']?.toString(),
                              )
                              .cast<Map<String, dynamic>?>()
                              .firstWhere(
                                (session) => session != null,
                                orElse: () => null,
                              );

                          if (runningSession != null) {
                            return FilledButton.tonal(
                              onPressed: () => onOpenSession(runningSession),
                              child: const Text('Open running'),
                            );
                          }

                          return FilledButton(
                            onPressed: () => onStartSession(target),
                            child: const Text('Start'),
                          );
                        },
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        if (recentSessions.isNotEmpty) ...[
          const SizedBox(height: 16),
          Text(
            'Recently stopped',
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 10),
          ...recentSessions
              .take(4)
              .map(
                (session) => Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Card(
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 18,
                        vertical: 8,
                      ),
                      title: Text(
                        session['targetName']?.toString() ?? 'Emulator',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(
                        session['closeReason']?.toString().trim().isNotEmpty ==
                                true
                            ? session['closeReason']?.toString() ?? ''
                            : session['status']?.toString() ?? 'Stopped',
                      ),
                      trailing: FilledButton.tonal(
                        onPressed: () => onStartSession({
                          'id': session['targetId'],
                          'platform': session['platform'],
                          'name': session['targetName'],
                          'supportsTouch': session['supportsTouch'],
                          'supportsText': session['supportsText'],
                        }),
                        child: const Text('Restart'),
                      ),
                    ),
                  ),
                ),
              ),
        ],
      ],
    );
  }
}

Uint8List? _decodeEmulatorFrame(String dataUrl) {
  if (dataUrl.isEmpty) {
    return null;
  }

  try {
    if (dataUrl.startsWith('data:')) {
      return UriData.parse(dataUrl).contentAsBytes();
    }
    return base64Decode(dataUrl);
  } catch (_) {
    final commaIndex = dataUrl.indexOf(',');
    if (commaIndex >= 0 && commaIndex + 1 < dataUrl.length) {
      try {
        return base64Decode(dataUrl.substring(commaIndex + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
}

class _DesktopLiveStreamCard extends StatelessWidget {
  const _DesktopLiveStreamCard({
    required this.stream,
    required this.onStart,
    required this.onRefresh,
    required this.onStop,
  });

  final Map<String, dynamic>? stream;
  final VoidCallback onStart;
  final VoidCallback onRefresh;
  final VoidCallback onStop;

  @override
  Widget build(BuildContext context) {
    final status = stream?['status']?.toString() ?? 'idle';
    final imageBytes = _decodeEmulatorFrame(
      stream?['frameDataUrl']?.toString() ?? '',
    );
    final frameWidth = (stream?['frameWidth'] as num?)?.toDouble() ?? 720;
    final frameHeight = (stream?['frameHeight'] as num?)?.toDouble() ?? 450;
    final isActive = status == 'active';
    final hasError = stream?['error']?.toString().isNotEmpty == true;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Desktop preview',
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                  ),
                ),
                _TagChip(label: status),
              ],
            ),
            const SizedBox(height: 8),
            const Text(
              'Keep an eye on your actual desktop while you drive it from the Console with prompts.',
              style: TextStyle(color: Color(0xFF9EB1C6)),
            ),
            const SizedBox(height: 14),
            AspectRatio(
              aspectRatio: frameWidth / frameHeight,
              child: Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: const Color(0xFF02070C),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: const Color(0x2238D7FF)),
                ),
                child: imageBytes == null
                    ? const Center(
                        child: Text(
                          'Start live preview to stream the desktop here.',
                          style: TextStyle(color: Color(0xFF9EB1C6)),
                          textAlign: TextAlign.center,
                        ),
                      )
                    : Image.memory(
                        imageBytes,
                        fit: BoxFit.cover,
                        gaplessPlayback: true,
                        errorBuilder: (context, error, stackTrace) {
                          return const Center(
                            child: Text(
                              'DeskPilot could not render this desktop frame yet.',
                              style: TextStyle(color: Color(0xFF9EB1C6)),
                              textAlign: TextAlign.center,
                            ),
                          );
                        },
                      ),
              ),
            ),
            if (hasError) ...[
              const SizedBox(height: 12),
              _TaskResponsePanel(
                title: 'Stream issue',
                body:
                    stream?['error']?.toString() ??
                    'Unknown desktop preview error.',
                color: const Color(0xFFFFC5D1),
              ),
            ],
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.icon(
                  onPressed: isActive ? null : onStart,
                  icon: const Icon(Icons.cast_connected_rounded),
                  label: const Text('Start preview'),
                ),
                FilledButton.tonalIcon(
                  onPressed: isActive ? onRefresh : null,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Refresh'),
                ),
                FilledButton.tonalIcon(
                  onPressed: isActive ? onStop : null,
                  icon: const Icon(Icons.stop_circle_outlined),
                  label: const Text('Stop'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _EmulatorSessionCard extends StatelessWidget {
  const _EmulatorSessionCard({
    required this.session,
    required this.emulatorTextController,
    required this.onStop,
    required this.onOpenFullscreen,
    required this.onTapFrame,
    required this.onSendKey,
    required this.onSendText,
    required this.onRefresh,
  });

  final Map<String, dynamic> session;
  final TextEditingController emulatorTextController;
  final VoidCallback onStop;
  final VoidCallback onOpenFullscreen;
  final void Function(double x, double y) onTapFrame;
  final ValueChanged<String> onSendKey;
  final ValueChanged<String> onSendText;
  final VoidCallback onRefresh;

  @override
  Widget build(BuildContext context) {
    final supportsTouch = session['supportsTouch'] == true;
    final supportsText = session['supportsText'] == true;
    final width = (session['frameWidth'] as num?)?.toDouble() ?? 390;
    final height = (session['frameHeight'] as num?)?.toDouble() ?? 844;
    final dataUrl = session['frameDataUrl']?.toString() ?? '';
    final imageBytes = _decodeEmulatorFrame(dataUrl);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        session['targetName']?.toString() ?? 'Emulator',
                        style: const TextStyle(
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          _TagChip(
                            label:
                                session['platform']?.toString() ?? 'emulator',
                          ),
                          _TagChip(
                            label: session['status']?.toString() ?? 'active',
                          ),
                          _TagChip(
                            label: supportsTouch
                                ? 'Touch enabled'
                                : 'Preview only',
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
                FilledButton.tonalIcon(
                  onPressed: onOpenFullscreen,
                  icon: const Icon(Icons.open_in_full_rounded),
                  label: const Text('Fullscreen'),
                ),
                FilledButton.tonalIcon(
                  onPressed: onStop,
                  icon: const Icon(Icons.stop_circle_outlined),
                  label: const Text('Stop'),
                ),
              ],
            ),
            const SizedBox(height: 14),
            AspectRatio(
              aspectRatio: width / height,
              child: Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: const Color(0xFF02070C),
                  borderRadius: BorderRadius.circular(24),
                  border: Border.all(color: const Color(0x2238D7FF)),
                ),
                child: LayoutBuilder(
                  builder: (context, constraints) {
                    final preview = imageBytes == null
                        ? const Center(
                            child: Text(
                              'Waiting for the first frame...',
                              style: TextStyle(color: Color(0xFF9EB1C6)),
                            ),
                          )
                        : Image.memory(
                            imageBytes,
                            fit: BoxFit.cover,
                            width: constraints.maxWidth,
                            height: constraints.maxHeight,
                            gaplessPlayback: true,
                            errorBuilder: (context, error, stackTrace) {
                              return const Center(
                                child: Text(
                                  'DeskPilot could not render this frame yet.',
                                  style: TextStyle(color: Color(0xFF9EB1C6)),
                                  textAlign: TextAlign.center,
                                ),
                              );
                            },
                          );

                    return GestureDetector(
                      onTapDown: supportsTouch
                          ? (details) {
                              final x =
                                  details.localPosition.dx /
                                  constraints.maxWidth *
                                  width;
                              final y =
                                  details.localPosition.dy /
                                  constraints.maxHeight *
                                  height;
                              onTapFrame(x, y);
                            }
                          : null,
                      child: Stack(
                        children: [
                          Positioned.fill(child: preview),
                          if (!supportsTouch)
                            const Positioned(
                              left: 12,
                              top: 12,
                              child: _TagChip(label: 'Preview only'),
                            ),
                        ],
                      ),
                    );
                  },
                ),
              ),
            ),
            const SizedBox(height: 12),
            if (session['error']?.toString().isNotEmpty == true) ...[
              _TaskResponsePanel(
                title: 'Stream issue',
                body:
                    session['error']?.toString() ??
                    'Unknown emulator stream error.',
                color: const Color(0xFFFFC5D1),
              ),
              const SizedBox(height: 12),
            ],
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                FilledButton.tonalIcon(
                  onPressed: onRefresh,
                  icon: const Icon(Icons.refresh_rounded),
                  label: const Text('Refresh'),
                ),
                if (supportsTouch) ...[
                  FilledButton.tonalIcon(
                    onPressed: () => onSendKey('back'),
                    icon: const Icon(Icons.arrow_back_rounded),
                    label: const Text('Back'),
                  ),
                  FilledButton.tonalIcon(
                    onPressed: () => onSendKey('home'),
                    icon: const Icon(Icons.home_rounded),
                    label: const Text('Home'),
                  ),
                  FilledButton.tonalIcon(
                    onPressed: () => onSendKey('app_switch'),
                    icon: const Icon(Icons.apps_rounded),
                    label: const Text('Apps'),
                  ),
                ],
              ],
            ),
            if (supportsText) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: emulatorTextController,
                      decoration: const InputDecoration(
                        hintText: 'Send text to the emulator',
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  FilledButton(
                    onPressed: () {
                      final text = emulatorTextController.text.trim();
                      if (text.isEmpty) {
                        return;
                      }
                      onSendText(text);
                      emulatorTextController.clear();
                    },
                    child: const Text('Type'),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _EmulatorSessionScreen extends StatelessWidget {
  const _EmulatorSessionScreen({
    required this.ownerUid,
    required this.desktopId,
    required this.desktopName,
    required this.initialTarget,
    required this.initialSession,
    required this.emulatorTextController,
    required this.onStopSession,
    required this.onSendControl,
  });

  final String ownerUid;
  final String desktopId;
  final String desktopName;
  final Map<String, dynamic>? initialTarget;
  final Map<String, dynamic>? initialSession;
  final TextEditingController emulatorTextController;
  final ValueChanged<Map<String, dynamic>> onStopSession;
  final Future<void> Function({
    String? desktopId,
    required String sessionId,
    required String controlType,
    double? x,
    double? y,
    String? key,
    String? text,
  })
  onSendControl;

  Stream<QuerySnapshot<Map<String, dynamic>>> _sessionStream() {
    return FirebaseFirestore.instance
        .collection('emulatorSessions')
        .where('ownerUid', isEqualTo: ownerUid)
        .where('desktopDeviceId', isEqualTo: desktopId)
        .snapshots();
  }

  Map<String, dynamic>? _findMatchingSession(
    List<Map<String, dynamic>> sessions,
  ) {
    final initialSessionId = initialSession?['id']?.toString() ?? '';
    if (initialSessionId.isNotEmpty) {
      for (final session in sessions) {
        if (session['id']?.toString() == initialSessionId) {
          return session;
        }
      }
    }

    final targetId =
        initialSession?['targetId']?.toString() ??
        initialTarget?['id']?.toString() ??
        '';
    final platform =
        initialSession?['platform']?.toString() ??
        initialTarget?['platform']?.toString() ??
        '';

    for (final session in sessions) {
      if (targetId.isNotEmpty && session['targetId']?.toString() != targetId) {
        continue;
      }
      if (platform.isNotEmpty && session['platform']?.toString() != platform) {
        continue;
      }
      return session;
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final targetName =
        initialSession?['targetName']?.toString() ??
        initialTarget?['name']?.toString() ??
        'Emulator';
    final targetPlatform =
        initialSession?['platform']?.toString() ??
        initialTarget?['platform']?.toString() ??
        'emulator';
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final keyboardVisible = bottomInset > 0;

    return Scaffold(
      appBar: AppBar(
        title: Text(targetName),
        actions: [
          if (keyboardVisible)
            IconButton(
              onPressed: () => FocusManager.instance.primaryFocus?.unfocus(),
              icon: const Icon(Icons.keyboard_hide_rounded),
              tooltip: 'Hide keyboard',
            ),
        ],
      ),
      body: SafeArea(
        bottom: !keyboardVisible,
        child: AnimatedPadding(
          duration: const Duration(milliseconds: 180),
          curve: Curves.easeOut,
          padding: EdgeInsets.only(bottom: bottomInset),
          child: StreamBuilder<QuerySnapshot<Map<String, dynamic>>>(
            stream: _sessionStream(),
            builder: (context, snapshot) {
              final sessions =
                  snapshot.data?.docs
                      .map((doc) => {'id': doc.id, ...doc.data()})
                      .toList() ??
                  const <Map<String, dynamic>>[];
              final session = _findMatchingSession(sessions);

              if (session == null) {
                return Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                targetName,
                                style: const TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  _TagChip(label: targetPlatform),
                                  _TagChip(label: desktopName),
                                  const _TagChip(label: 'Starting'),
                                ],
                              ),
                              const SizedBox(height: 12),
                              const Text(
                                'DeskPilot has asked your desktop to start this emulator session. As soon as the first frame arrives, it will appear here in fullscreen.',
                                style: TextStyle(color: Color(0xFF9EB1C6)),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 16),
                      const Expanded(
                        child: Card(
                          child: Center(
                            child: Padding(
                              padding: EdgeInsets.all(24),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  CircularProgressIndicator(),
                                  SizedBox(height: 16),
                                  Text(
                                    'Waiting for the emulator preview...',
                                    style: TextStyle(
                                      fontSize: 18,
                                      fontWeight: FontWeight.w700,
                                    ),
                                    textAlign: TextAlign.center,
                                  ),
                                  SizedBox(height: 8),
                                  Text(
                                    'Leave this screen open while your desktop boots the target and starts streaming it.',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(color: Color(0xFF9EB1C6)),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              }

              final sessionStatus = session['status']?.toString() ?? 'active';
              if (sessionStatus != 'active') {
                return Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    children: [
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(18),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                session['targetName']?.toString() ?? targetName,
                                style: const TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: [
                                  _TagChip(
                                    label:
                                        session['platform']?.toString() ??
                                        targetPlatform,
                                  ),
                                  _TagChip(label: sessionStatus),
                                ],
                              ),
                              const SizedBox(height: 12),
                              Text(
                                session['closeReason']
                                            ?.toString()
                                            .trim()
                                            .isNotEmpty ==
                                        true
                                    ? session['closeReason']?.toString() ?? ''
                                    : 'This emulator session is no longer running on the desktop.',
                                style: const TextStyle(
                                  color: Color(0xFF9EB1C6),
                                ),
                              ),
                              const SizedBox(height: 14),
                              FilledButton(
                                onPressed: () =>
                                    Navigator.of(context).maybePop(),
                                child: const Text('Back to Live'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              }

              final supportsTouch = session['supportsTouch'] == true;
              final supportsText = session['supportsText'] == true;
              final width = (session['frameWidth'] as num?)?.toDouble() ?? 390;
              final height =
                  (session['frameHeight'] as num?)?.toDouble() ?? 844;
              final dataUrl = session['frameDataUrl']?.toString() ?? '';
              final imageBytes = _decodeEmulatorFrame(dataUrl);

              return Padding(
                padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
                child: Column(
                  children: [
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              session['targetName']?.toString() ?? targetName,
                              style: const TextStyle(
                                fontSize: 22,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                _TagChip(
                                  label:
                                      session['platform']?.toString() ??
                                      targetPlatform,
                                ),
                                _TagChip(
                                  label:
                                      session['status']?.toString() ?? 'active',
                                ),
                                _TagChip(
                                  label: supportsTouch
                                      ? 'Remote controls enabled'
                                      : 'Fullscreen preview',
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Text(
                              supportsTouch
                                  ? 'Tap directly on the fullscreen preview and use the controls below to drive the emulator from this controller.'
                                  : 'This session is streaming fullscreen preview right now. Direct touch controls are not available yet for this target from the desktop backend.',
                              style: const TextStyle(color: Color(0xFF9EB1C6)),
                            ),
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Expanded(
                      child: Card(
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: LayoutBuilder(
                            builder: (context, constraints) {
                              final preview = imageBytes == null
                                  ? const Center(
                                      child: Text(
                                        'Waiting for the first frame...',
                                        style: TextStyle(
                                          color: Color(0xFF9EB1C6),
                                        ),
                                      ),
                                    )
                                  : Image.memory(
                                      imageBytes,
                                      fit: BoxFit.contain,
                                      width: constraints.maxWidth,
                                      height: constraints.maxHeight,
                                      gaplessPlayback: true,
                                      errorBuilder: (context, error, stackTrace) {
                                        return const Center(
                                          child: Text(
                                            'DeskPilot could not render this frame yet.',
                                            style: TextStyle(
                                              color: Color(0xFF9EB1C6),
                                            ),
                                            textAlign: TextAlign.center,
                                          ),
                                        );
                                      },
                                    );

                              return Container(
                                clipBehavior: Clip.antiAlias,
                                decoration: BoxDecoration(
                                  color: const Color(0xFF02070C),
                                  borderRadius: BorderRadius.circular(24),
                                  border: Border.all(
                                    color: const Color(0x2238D7FF),
                                  ),
                                ),
                                child: GestureDetector(
                                  onTapDown: supportsTouch
                                      ? (details) {
                                          final x =
                                              details.localPosition.dx /
                                              constraints.maxWidth *
                                              width;
                                          final y =
                                              details.localPosition.dy /
                                              constraints.maxHeight *
                                              height;
                                          onSendControl(
                                            desktopId: desktopId,
                                            sessionId:
                                                session['id']?.toString() ?? '',
                                            controlType: 'tap',
                                            x: x,
                                            y: y,
                                          );
                                        }
                                      : null,
                                  child: Stack(
                                    children: [
                                      Positioned.fill(child: preview),
                                      if (!supportsTouch)
                                        const Positioned(
                                          left: 12,
                                          top: 12,
                                          child: _TagChip(
                                            label: 'Preview only',
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (session['error']?.toString().isNotEmpty == true) ...[
                      _TaskResponsePanel(
                        title: 'Stream issue',
                        body:
                            session['error']?.toString() ??
                            'Unknown emulator stream error.',
                        color: const Color(0xFFFFC5D1),
                      ),
                      const SizedBox(height: 12),
                    ],
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                FilledButton.tonalIcon(
                                  onPressed: () => onSendControl(
                                    desktopId: desktopId,
                                    sessionId: session['id']?.toString() ?? '',
                                    controlType: 'refresh',
                                  ),
                                  icon: const Icon(Icons.refresh_rounded),
                                  label: const Text('Refresh'),
                                ),
                                FilledButton.tonalIcon(
                                  onPressed: () => onStopSession(session),
                                  icon: const Icon(Icons.stop_circle_outlined),
                                  label: const Text('Stop'),
                                ),
                                if (supportsTouch) ...[
                                  FilledButton.tonalIcon(
                                    onPressed: () => onSendControl(
                                      desktopId: desktopId,
                                      sessionId:
                                          session['id']?.toString() ?? '',
                                      controlType: 'key',
                                      key: 'back',
                                    ),
                                    icon: const Icon(Icons.arrow_back_rounded),
                                    label: const Text('Back'),
                                  ),
                                  FilledButton.tonalIcon(
                                    onPressed: () => onSendControl(
                                      desktopId: desktopId,
                                      sessionId:
                                          session['id']?.toString() ?? '',
                                      controlType: 'key',
                                      key: 'home',
                                    ),
                                    icon: const Icon(Icons.home_rounded),
                                    label: const Text('Home'),
                                  ),
                                  FilledButton.tonalIcon(
                                    onPressed: () => onSendControl(
                                      desktopId: desktopId,
                                      sessionId:
                                          session['id']?.toString() ?? '',
                                      controlType: 'key',
                                      key: 'app_switch',
                                    ),
                                    icon: const Icon(Icons.apps_rounded),
                                    label: const Text('Apps'),
                                  ),
                                ],
                              ],
                            ),
                            if (supportsText) ...[
                              const SizedBox(height: 12),
                              Row(
                                children: [
                                  Expanded(
                                    child: TextField(
                                      controller: emulatorTextController,
                                      onTapOutside: (_) => FocusManager
                                          .instance
                                          .primaryFocus
                                          ?.unfocus(),
                                      decoration: const InputDecoration(
                                        hintText: 'Send text to the emulator',
                                      ),
                                    ),
                                  ),
                                  const SizedBox(width: 10),
                                  FilledButton(
                                    onPressed: () {
                                      final text = emulatorTextController.text
                                          .trim();
                                      if (text.isEmpty) {
                                        return;
                                      }
                                      onSendControl(
                                        desktopId: desktopId,
                                        sessionId:
                                            session['id']?.toString() ?? '',
                                        controlType: 'text',
                                        text: text,
                                      );
                                      emulatorTextController.clear();
                                    },
                                    child: const Text('Type'),
                                  ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class _TaskResponsePanel extends StatelessWidget {
  const _TaskResponsePanel({
    required this.title,
    required this.body,
    required this.color,
  });

  final String title;
  final String body;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0x181A3B52),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 12,
              letterSpacing: 0.4,
              color: Color(0xFF8DA5BC),
            ),
          ),
          const SizedBox(height: 8),
          SelectableText(body, style: TextStyle(color: color, height: 1.4)),
        ],
      ),
    );
  }
}

enum _TaskConversationRole { user, assistant, system, error }

class _TaskConversationBubble extends StatelessWidget {
  const _TaskConversationBubble({
    required this.title,
    required this.body,
    required this.role,
    this.maxLines,
    this.footer,
  });

  final String title;
  final String body;
  final _TaskConversationRole role;
  final int? maxLines;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final isUser = role == _TaskConversationRole.user;
    final Color accent;
    final Color background;
    final Alignment alignment;

    switch (role) {
      case _TaskConversationRole.user:
        accent = const Color(0xFF4AD7FF);
        background = const Color(0x2238D7FF);
        alignment = Alignment.centerRight;
      case _TaskConversationRole.assistant:
        accent = const Color(0xFFB9EEFF);
        background = const Color(0x181A3B52);
        alignment = Alignment.centerLeft;
      case _TaskConversationRole.system:
        accent = const Color(0xFFFFE0AE);
        background = const Color(0x18AA6A00);
        alignment = Alignment.centerLeft;
      case _TaskConversationRole.error:
        accent = const Color(0xFFFFBBC9);
        background = const Color(0x18A11238);
        alignment = Alignment.centerLeft;
    }

    return Align(
      alignment: alignment,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 540),
        child: Container(
          padding: const EdgeInsets.fromLTRB(15, 12, 15, 12),
          decoration: BoxDecoration(
            color: background,
            borderRadius: BorderRadius.only(
              topLeft: const Radius.circular(20),
              topRight: const Radius.circular(20),
              bottomLeft: Radius.circular(
                role == _TaskConversationRole.user ? 20 : 8,
              ),
              bottomRight: Radius.circular(
                role == _TaskConversationRole.user ? 8 : 20,
              ),
            ),
            border: Border.all(color: accent.withValues(alpha: 0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  letterSpacing: 0.4,
                  color: Color(0xFF8DA5BC),
                ),
              ),
              const SizedBox(height: 10),
              if (maxLines == null)
                SelectableText(
                  body,
                  style: TextStyle(color: accent, height: 1.5),
                )
              else
                Text(
                  body,
                  maxLines: maxLines,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(color: accent, height: 1.5),
                ),
              if (footer != null) ...[const SizedBox(height: 14), footer!],
              if (isUser && maxLines != null && body.trim().isNotEmpty) ...[
                const SizedBox(height: 12),
                const Text(
                  'Open full screen to keep reading and reply in the same thread.',
                  style: TextStyle(color: Color(0xFF8DA5BC), fontSize: 12),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _PromptMediaSection extends StatelessWidget {
  const _PromptMediaSection({
    required this.title,
    required this.subtitle,
    required this.attachments,
    this.isUploading = false,
    this.onAddImage,
    this.onAddVideo,
    this.onRemove,
  });

  final String title;
  final String subtitle;
  final List<Map<String, dynamic>> attachments;
  final bool isUploading;
  final VoidCallback? onAddImage;
  final VoidCallback? onAddVideo;
  final ValueChanged<String>? onRemove;

  @override
  Widget build(BuildContext context) {
    final canAdd = onAddImage != null || onAddVideo != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 6),
        Text(subtitle, style: const TextStyle(color: Color(0xFF9EB1C6))),
        if (canAdd) ...[
          const SizedBox(height: 10),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (onAddImage != null)
                FilledButton.tonalIcon(
                  onPressed: isUploading ? null : onAddImage,
                  icon: const Icon(Icons.image_outlined),
                  label: const Text('Add image'),
                ),
              if (onAddVideo != null)
                FilledButton.tonalIcon(
                  onPressed: isUploading ? null : onAddVideo,
                  icon: const Icon(Icons.video_library_outlined),
                  label: const Text('Add video'),
                ),
            ],
          ),
        ],
        if (isUploading) ...[
          const SizedBox(height: 10),
          const LinearProgressIndicator(minHeight: 3),
        ],
        if (attachments.isNotEmpty) ...[
          const SizedBox(height: 12),
          SizedBox(
            height: 140,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: attachments.length,
              separatorBuilder: (context, index) => const SizedBox(width: 10),
              itemBuilder: (context, index) => _MediaAttachmentCard(
                attachment: attachments[index],
                onRemove: onRemove == null
                    ? null
                    : () =>
                          onRemove!(attachments[index]['id']?.toString() ?? ''),
              ),
            ),
          ),
        ] else if (!canAdd) ...[
          const SizedBox(height: 10),
          const Text(
            'No media was attached to this prompt.',
            style: TextStyle(color: Color(0xFF9EB1C6)),
          ),
        ],
      ],
    );
  }
}

class _MediaAttachmentCard extends StatelessWidget {
  const _MediaAttachmentCard({required this.attachment, this.onRemove});

  final Map<String, dynamic> attachment;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final name = attachment['name']?.toString().trim().isNotEmpty == true
        ? attachment['name']?.toString().trim() ?? 'Attachment'
        : 'Attachment';
    final sizeBytes =
        int.tryParse(attachment['sizeBytes']?.toString() ?? '') ?? 0;
    final isImage = _attachmentIsImage(attachment);
    final url = attachment['downloadUrl']?.toString().trim() ?? '';
    final meta = [
      attachment['kind']?.toString().trim(),
      _formatAttachmentSize(sizeBytes),
    ].where((part) => part != null && part.isNotEmpty).join(' • ');

    return Container(
      width: 156,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: const Color(0x181A3B52),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0x2238D7FF)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Stack(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: SizedBox(
                  height: 72,
                  width: double.infinity,
                  child: isImage && url.isNotEmpty
                      ? Image.network(
                          url,
                          fit: BoxFit.cover,
                          errorBuilder: (context, error, stackTrace) =>
                              _attachmentFallback(),
                        )
                      : _attachmentFallback(isVideo: !isImage),
                ),
              ),
              if (onRemove != null)
                Positioned(
                  right: 6,
                  top: 6,
                  child: InkWell(
                    onTap: onRemove,
                    borderRadius: BorderRadius.circular(999),
                    child: Container(
                      padding: const EdgeInsets.all(4),
                      decoration: const BoxDecoration(
                        color: Color(0xCC06111B),
                        shape: BoxShape.circle,
                      ),
                      child: const Icon(Icons.close_rounded, size: 16),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            name,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
          if (meta.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(
              meta,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: Color(0xFF9EB1C6), fontSize: 12),
            ),
          ],
        ],
      ),
    );
  }

  Widget _attachmentFallback({bool isVideo = false}) {
    return Container(
      color: const Color(0x221E4A63),
      child: Center(
        child: Icon(
          isVideo ? Icons.video_file_rounded : Icons.image_outlined,
          size: 28,
          color: const Color(0xFF96E8FF),
        ),
      ),
    );
  }
}

class _QuotedReplyPreview extends StatelessWidget {
  const _QuotedReplyPreview({
    required this.title,
    required this.body,
    required this.color,
    this.maxHeight = 150,
  });

  final String title;
  final String body;
  final Color color;
  final double maxHeight;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0x181A3B52),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: const TextStyle(
              fontSize: 12,
              letterSpacing: 0.4,
              color: Color(0xFF8DA5BC),
            ),
          ),
          const SizedBox(height: 8),
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: maxHeight),
            child: SingleChildScrollView(
              child: SelectableText(
                body,
                style: TextStyle(color: color, height: 1.4),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ConversationReplyStrip extends StatelessWidget {
  const _ConversationReplyStrip({
    required this.body,
    required this.color,
    this.maxHeight = 136,
  });

  final String body;
  final Color color;
  final double maxHeight;

  @override
  Widget build(BuildContext context) {
    return IntrinsicHeight(
      child: Container(
        width: double.infinity,
        decoration: BoxDecoration(
          color: const Color(0x181A3B52),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: color.withValues(alpha: 0.32)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 4,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.9),
                borderRadius: const BorderRadius.horizontal(
                  left: Radius.circular(18),
                ),
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Replying to',
                      style: TextStyle(
                        fontSize: 12,
                        color: Color(0xFF8DA5BC),
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: maxHeight),
                      child: SingleChildScrollView(
                        child: SelectableText(
                          body,
                          style: TextStyle(
                            color: color,
                            height: 1.38,
                            fontSize: 14,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LiveConsolePanel extends StatelessWidget {
  const _LiveConsolePanel({required this.logs});

  final String logs;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF02070C),
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0x2238D7FF)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.terminal_rounded, size: 16, color: Color(0xFF7ED8FF)),
              SizedBox(width: 8),
              Text(
                'Live terminal output',
                style: TextStyle(
                  fontSize: 12,
                  letterSpacing: 0.4,
                  color: Color(0xFF8DA5BC),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 220),
            child: SingleChildScrollView(
              child: SelectableText(
                logs,
                style: const TextStyle(
                  fontFamily: 'monospace',
                  fontSize: 12,
                  height: 1.35,
                  color: Color(0xFFE8F6FF),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SettingsTab extends StatelessWidget {
  const _SettingsTab({
    required this.notificationsEnabled,
    required this.notificationsSupported,
    required this.biometricLockEnabled,
    required this.installationId,
    required this.pairScannerSupported,
    required this.clearedThreadCount,
    required this.onNotificationsChanged,
    required this.onBiometricChanged,
    required this.onPairPressed,
    required this.onRestoreClearedThreads,
  });

  final bool notificationsEnabled;
  final bool notificationsSupported;
  final bool biometricLockEnabled;
  final String installationId;
  final bool pairScannerSupported;
  final int clearedThreadCount;
  final ValueChanged<bool> onNotificationsChanged;
  final ValueChanged<bool> onBiometricChanged;
  final VoidCallback onPairPressed;
  final VoidCallback onRestoreClearedThreads;

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        const _PageHeroCard(
          eyebrow: 'Settings',
          title: 'Make DeskPilot fit your flow',
          description:
              'Notifications, local lock, pairing, and thread cleanup all live here.',
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              children: [
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Push notifications'),
                  subtitle: Text(
                    notificationsSupported
                        ? 'Receive task queued, running, completed, failed, and approval-needed alerts.'
                        : 'Push notifications are currently available on Android and iOS only.',
                  ),
                  value: notificationsSupported ? notificationsEnabled : false,
                  onChanged: notificationsSupported
                      ? onNotificationsChanged
                      : null,
                ),
                const Divider(height: 1),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Biometric lock'),
                  subtitle: const Text(
                    'Require local unlock when reopening DeskPilot on this controller.',
                  ),
                  value: biometricLockEnabled,
                  onChanged: onBiometricChanged,
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Thread management',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                Text(
                  clearedThreadCount == 0
                      ? 'No threads are currently cleared from DeskPilot.'
                      : '$clearedThreadCount thread${clearedThreadCount == 1 ? '' : 's'} are hidden from the inbox right now.',
                  style: const TextStyle(color: Color(0xFF9EB1C6)),
                ),
                const SizedBox(height: 12),
                FilledButton.tonalIcon(
                  onPressed: clearedThreadCount == 0
                      ? null
                      : onRestoreClearedThreads,
                  icon: const Icon(Icons.history_rounded),
                  label: const Text('Restore cleared threads'),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Manual pairing',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                Text(
                  pairScannerSupported
                      ? 'Same-account devices connect automatically, but you can still scan a QR code or paste a pairing link if needed.'
                      : 'Same-account devices connect automatically, but you can still paste a pairing link from the main computer if needed.',
                  style: TextStyle(color: Color(0xFF9EB1C6)),
                ),
                const SizedBox(height: 12),
                FilledButton.tonal(
                  onPressed: onPairPressed,
                  child: Text(
                    pairScannerSupported
                        ? 'Scan QR or paste link'
                        : 'Paste pairing link',
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Installation profile',
                  style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                SelectableText(
                  'Installation ID: $installationId',
                  style: const TextStyle(color: Color(0xFF9EB1C6)),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

String _formatRelativeTimestamp(dynamic value) {
  DateTime? dateTime;
  if (value is Timestamp) {
    dateTime = value.toDate();
  } else if (value is DateTime) {
    dateTime = value;
  }
  if (dateTime == null) {
    return '';
  }

  final diff = DateTime.now().difference(dateTime);
  if (diff.inMinutes < 1) {
    return 'now';
  }
  if (diff.inHours < 1) {
    return '${diff.inMinutes}m';
  }
  if (diff.inDays < 1) {
    return '${diff.inHours}h';
  }
  if (diff.inDays < 7) {
    return '${diff.inDays}d';
  }
  return '${dateTime.day}/${dateTime.month}';
}

class _PageHeroCard extends StatelessWidget {
  const _PageHeroCard({
    required this.eyebrow,
    required this.title,
    required this.description,
    this.chips = const <String>[],
  });

  final String eyebrow;
  final String title;
  final String description;
  final List<String> chips;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        eyebrow,
                        style: const TextStyle(
                          color: Color(0xFF96E8FF),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        title,
                        style: const TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        description,
                        style: const TextStyle(
                          color: Color(0xFF9EB1C6),
                          height: 1.45,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            if (chips.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: chips.map((chip) => _TagChip(label: chip)).toList(),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _TagChip extends StatelessWidget {
  const _TagChip({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
      decoration: BoxDecoration(
        color: const Color(0x2239D4FF),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
      ),
    );
  }
}

class _PairScannerScreen extends StatefulWidget {
  const _PairScannerScreen({required this.scannerEnabled});

  final bool scannerEnabled;

  @override
  State<_PairScannerScreen> createState() => _PairScannerScreenState();
}

class _PairScannerScreenState extends State<_PairScannerScreen> {
  final _manualLinkController = TextEditingController();
  bool _handled = false;

  @override
  void dispose() {
    _manualLinkController.dispose();
    super.dispose();
  }

  void _submitManualLink() {
    final value = _manualLinkController.text.trim();
    if (value.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Paste a pairing link first.')),
      );
      return;
    }
    Navigator.of(context).pop(value);
  }

  Future<void> _pasteFromClipboard() async {
    final data = await Clipboard.getData(Clipboard.kTextPlain);
    final text = data?.text?.trim() ?? '';
    if (text.isEmpty) {
      if (!mounted) {
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Clipboard does not contain text yet.')),
      );
      return;
    }
    _manualLinkController.text = text;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(
          widget.scannerEnabled ? 'Connect a desktop' : 'Paste pairing link',
        ),
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                widget.scannerEnabled
                    ? 'Scan the QR code on the main computer, or paste its pairing link below.'
                    : 'Paste the pairing link from the main computer to connect this desktop controller.',
                style: const TextStyle(color: Color(0xFF9EB1C6), height: 1.45),
              ),
              if (widget.scannerEnabled) ...[
                const SizedBox(height: 16),
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(20),
                    child: MobileScanner(
                      onDetect: (capture) {
                        if (_handled) {
                          return;
                        }
                        final value = capture.barcodes.firstOrNull?.rawValue;
                        if (value == null || value.isEmpty) {
                          return;
                        }
                        _handled = true;
                        Navigator.of(context).pop(value);
                      },
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                const Text(
                  'Or paste the pairing link manually',
                  style: TextStyle(fontWeight: FontWeight.w700),
                ),
              ] else ...[
                const SizedBox(height: 16),
              ],
              const SizedBox(height: 12),
              TextField(
                controller: _manualLinkController,
                keyboardType: TextInputType.url,
                minLines: 1,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Pairing link',
                  hintText: 'https://deskpilot-1fad9.web.app/pair?...',
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _pasteFromClipboard,
                      icon: const Icon(Icons.content_paste_rounded),
                      label: const Text('Paste'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton(
                      onPressed: _submitManualLink,
                      child: const Text('Connect'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
