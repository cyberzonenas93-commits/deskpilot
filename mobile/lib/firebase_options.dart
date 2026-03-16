import 'package:firebase_core/firebase_core.dart' show FirebaseOptions;
import 'package:flutter/foundation.dart'
    show defaultTargetPlatform, kIsWeb, TargetPlatform;

class DefaultFirebaseOptions {
  static FirebaseOptions get currentPlatform {
    if (kIsWeb) {
      throw UnsupportedError('DeskPilot mobile is not configured for web.');
    }

    switch (defaultTargetPlatform) {
      case TargetPlatform.android:
        return android;
      case TargetPlatform.iOS:
        return ios;
      case TargetPlatform.macOS:
        return ios;
      case TargetPlatform.windows:
        return desktop;
      case TargetPlatform.linux:
        return desktop;
      default:
        throw UnsupportedError(
          'DefaultFirebaseOptions are not supported for this platform.',
        );
    }
  }

  static const FirebaseOptions android = FirebaseOptions(
    apiKey: 'AIzaSyC95yvA9nKxDEop2Yl0YrYfI7YdXK377Wk',
    appId: '1:192578940522:android:d34ae8897474eb1d712413',
    messagingSenderId: '192578940522',
    projectId: 'deskpilot-1fad9',
    storageBucket: 'deskpilot-1fad9.firebasestorage.app',
  );

  static const FirebaseOptions ios = FirebaseOptions(
    apiKey: 'AIzaSyBkwiqPudeX9KxId1aUu24sMqzL1sKmgdY',
    appId: '1:192578940522:ios:aacc18685ff817da712413',
    messagingSenderId: '192578940522',
    projectId: 'deskpilot-1fad9',
    storageBucket: 'deskpilot-1fad9.firebasestorage.app',
    iosBundleId: 'com.deskpilot.app',
  );

  static const FirebaseOptions desktop = FirebaseOptions(
    apiKey: 'AIzaSyCtgjZtoMIh_F8_1u3oiN-FdlKMrYeJRBk',
    appId: '1:192578940522:web:a6f0514b48384848712413',
    messagingSenderId: '192578940522',
    projectId: 'deskpilot-1fad9',
    authDomain: 'deskpilot-1fad9.firebaseapp.com',
    storageBucket: 'deskpilot-1fad9.firebasestorage.app',
    measurementId: 'G-99MBDB8008',
  );
}
