import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';

const _navy = Color(0xFF0D2137);

/// Écran de paiement in-app (Stripe Checkout / PayPal / NotchPay hébergé).
/// Le client ne quitte jamais l'application : la page de paiement s'affiche
/// dans un WebView et l'écran se ferme automatiquement quand la plateforme
/// redirige vers la page succès / annulation configurée côté backend.
class PaymentWebViewScreen extends StatefulWidget {
  final String checkoutUrl;
  final String numero;

  const PaymentWebViewScreen({
    super.key,
    required this.checkoutUrl,
    required this.numero,
  });

  @override
  State<PaymentWebViewScreen> createState() => _PaymentWebViewScreenState();
}

class _PaymentWebViewScreenState extends State<PaymentWebViewScreen> {
  late final WebViewController _ctrl;
  bool _loading = true;
  int _progress = 0;
  bool _finished = false;

  /// L'URL de retour est configurée côté backend (FRONTEND_URL). On détecte
  /// la redirection vers /commande/succes (payé) ou /panier (annulé).
  bool _isSuccessUrl(String url) => url.contains('/commande/succes');

  bool _isCancelUrl(String url) =>
      url.contains('/panier') || url.contains('cancel=');

  void _onNavigation(String url) {
    if (_finished) return;
    if (_isSuccessUrl(url)) {
      _finished = true;
      Navigator.of(context).pop('success');
    } else if (_isCancelUrl(url)) {
      _finished = true;
      Navigator.of(context).pop('cancel');
    }
  }

  @override
  void initState() {
    super.initState();
    _ctrl = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) => mounted ? setState(() => _loading = true) : null,
        onPageFinished: (_) => mounted ? setState(() => _loading = false) : null,
        onProgress: (p) => mounted ? setState(() => _progress = p) : null,
        onNavigationRequest: (req) {
          _onNavigation(req.url);
          return NavigationDecision.navigate;
        },
      ))
      ..loadRequest(Uri.parse(widget.checkoutUrl));
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _confirmClose();
      },
      child: Scaffold(
        backgroundColor: const Color(0xFFF0F4F8),
        appBar: AppBar(
          backgroundColor: _navy,
          foregroundColor: Colors.white,
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Paiement sécurisé',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              Text(widget.numero,
                  style: const TextStyle(fontSize: 11, color: Colors.white60)),
            ],
          ),
          leading: IconButton(
            icon: const Icon(Icons.close),
            onPressed: _confirmClose,
          ),
          bottom: _loading
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(3),
                  child: LinearProgressIndicator(
                    value: _progress > 0 ? _progress / 100 : null,
                    backgroundColor: Colors.white24,
                    valueColor:
                        const AlwaysStoppedAnimation<Color>(Color(0xFFFBBF24)),
                  ),
                )
              : null,
        ),
        body: Column(
          children: [
            Container(
              width: double.infinity,
              color: const Color(0xFFE8F5E9),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
              child: const Row(
                children: [
                  Icon(Icons.lock_outline, size: 13, color: Color(0xFF2E7D32)),
                  SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      'Connexion chiffrée — vos données bancaires ne passent pas par nos serveurs.',
                      style: TextStyle(fontSize: 10.5, color: Color(0xFF2E7D32)),
                    ),
                  ),
                ],
              ),
            ),
            Expanded(child: WebViewWidget(controller: _ctrl)),
          ],
        ),
      ),
    );
  }

  void _confirmClose() {
    showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Interrompre le paiement ?'),
        content: const Text(
            'Si vous quittez maintenant, le paiement ne sera pas finalisé.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Continuer le paiement'),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Quitter', style: TextStyle(color: Colors.red)),
          ),
        ],
      ),
    ).then((quit) {
      if (quit == true && mounted) Navigator.of(context).pop('cancel');
    });
  }
}
