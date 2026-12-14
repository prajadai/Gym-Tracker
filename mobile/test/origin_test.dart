import 'package:flutter_test/flutter_test.dart';
import 'package:nextrep/main.dart';

void main() {
  test('camera access and navigation require the configured HTTPS origin', () {
    final site = Uri.parse('https://tracker.example');
    expect(trustedOrigin(site, site.resolve('/meals')), isTrue);
    for (final address in [
      'http://tracker.example',
      'https://tracker.example:8080',
      'https://tracker.example.other.test',
    ]) {
      expect(trustedOrigin(site, Uri.parse(address)), isFalse);
    }
  });
}
