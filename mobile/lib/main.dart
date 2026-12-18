import 'dart:io';

import 'package:flutter_inappwebview/flutter_inappwebview.dart';
import 'package:material_ui/material_ui.dart';
import 'package:permission_handler/permission_handler.dart';

const siteUrl = String.fromEnvironment(
  'NEXTREP_WEB_URL',
  defaultValue: 'https://gym-tracker-1-0q0c.onrender.com',
);

bool trustedOrigin(Uri site, Uri? candidate) =>
    site.scheme == 'https' &&
    candidate?.scheme == site.scheme &&
    candidate?.host == site.host &&
    candidate?.port == site.port;

void main() => runApp(const MaterialApp(home: Tracker()));

class Tracker extends StatefulWidget {
  const Tracker({super.key});

  @override
  State<Tracker> createState() => _TrackerState();
}

class _TrackerState extends State<Tracker> {
  final site = Uri.parse(siteUrl);
  String? error;
  int attempt = 0;

  @override
  Widget build(BuildContext context) {
    if (!site.hasAuthority || site.scheme != 'https') {
      return const Scaffold(
        body: Center(child: Text('Configure an HTTPS NextRep website URL.')),
      );
    }
    final bundled =
        Platform.isAndroid && const bool.fromEnvironment('NEXTREP_BUNDLED');
    final entry = bundled ? site.resolve('/bundled/nextrep/index.html') : site;
    return Scaffold(
      body: SafeArea(
        child: error != null
            ? Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(error!),
                    TextButton(
                      onPressed: () => setState(() {
                        error = null;
                        attempt++;
                      }),
                      child: const Text('Retry'),
                    ),
                  ],
                ),
              )
            : InAppWebView(
                key: ValueKey(attempt),
                initialUrlRequest: URLRequest(url: WebUri(entry.toString())),
                initialSettings: InAppWebViewSettings(
                  webViewAssetLoader: bundled
                      ? WebViewAssetLoader(
                          domain: site.host,
                          pathHandlers: [AssetsPathHandler(path: '/bundled/')],
                        )
                      : null,
                  allowsInlineMediaPlayback: true,
                  mediaPlaybackRequiresUserGesture: false,
                  useShouldOverrideUrlLoading: true,
                ),
                shouldOverrideUrlLoading: (controller, action) async =>
                    trustedOrigin(site, action.request.url)
                    ? NavigationActionPolicy.ALLOW
                    : NavigationActionPolicy.CANCEL,
                onLoadStop: (controller, url) async {
                  // Android's HTML file chooser also needs camera permission to offer capture.
                  if (Platform.isAndroid &&
                      trustedOrigin(site, url) &&
                      await Permission.camera.status.isDenied) {
                    await Permission.camera.request();
                  }
                },
                onPermissionRequest: (controller, request) async {
                  final cameraOnly =
                      request.resources.isNotEmpty &&
                      request.resources.every(
                        (value) => value == PermissionResourceType.CAMERA,
                      );
                  final allowed =
                      trustedOrigin(site, request.origin) &&
                      cameraOnly &&
                      (!Platform.isAndroid ||
                          await Permission.camera.request().isGranted);
                  return PermissionResponse(
                    resources: request.resources,
                    action: allowed
                        ? PermissionResponseAction.GRANT
                        : PermissionResponseAction.DENY,
                  );
                },
                onReceivedError: (controller, request, failure) {
                  if (mounted && request.isForMainFrame == true) {
                    setState(
                      () => error =
                          'Could not load NextRep. Check your connection.',
                    );
                  }
                },
              ),
      ),
    );
  }
}
