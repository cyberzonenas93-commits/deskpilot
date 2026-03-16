import 'package:flutter_test/flutter_test.dart';

import 'package:deskpilot_mobile/firebase_options.dart';

void main() {
  test('DeskPilot Firebase project id is wired', () {
    expect(DefaultFirebaseOptions.android.projectId, 'deskpilot-1fad9');
    expect(DefaultFirebaseOptions.ios.projectId, 'deskpilot-1fad9');
    expect(DefaultFirebaseOptions.desktop.projectId, 'deskpilot-1fad9');
  });
}
