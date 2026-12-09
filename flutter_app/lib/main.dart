// ANWAR AI TRADING PRO - Flutter Mobile Application main.dart
import 'package:flutter/material.dart';

void main() {
  runApp(const AnwarAITradingApp());
}

class AnwarAITradingApp extends StatelessWidget {
  const AnwarAITradingApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ANWAR AI TRADING PRO',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        brightness: Brightness.dark,
        scaffoldBackgroundColor: const Color(0xFF0A0B0E),
        primaryColor: const Color(0xFFD4AF37),
        colorScheme: const ColorScheme.dark(
          primary: Color(0xFFD4AF37),
          secondary: Color(0xFFF3E5AB),
          surface: Color(0xFF131722),
        ),
      ),
      home: const DashboardScreen(),
    );
  }
}

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  bool autoTrading = true;
  bool autoLot = true;
  bool autoSlTp = true;
  int positionsPerTrade = 10;
  double balance = 10450.75;
  double equity = 10620.40;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text(
          'ANWAR AI TRADING PRO',
          style: TextStyle(color: Color(0xFFD4AF37), fontWeight: FontWeight.bold),
        ),
        backgroundColor: const Color(0xFF131722),
        actions: [
          IconButton(
            icon: Icon(
              Icons.power_settings_new,
              color: autoTrading ? Colors.green : Colors.red,
            ),
            onPressed: () {
              setState(() {
                autoTrading = !autoTrading;
              });
            },
          )
        ],
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF1E222D), Color(0xFF131722)],
                ),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: const Color(0xFFD4AF37).withValues(alpha: 0.35),
                ),
              ),
              child: Column(
                children: [
                  const Text(
                    'MT5 DEMO ACCOUNT (EXNESS)',
                    style: TextStyle(color: Colors.grey, fontSize: 12),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '\$${balance.toStringAsFixed(2)}',
                    style: const TextStyle(
                      fontSize: 32,
                      fontWeight: FontWeight.bold,
                      color: Color(0xFFD4AF37),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceAround,
                    children: [
                      _buildMetric('Equity', '\$${equity.toStringAsFixed(2)}'),
                      _buildMetric('Win Rate', '84.2%'),
                      _buildMetric('Daily Profit', '+\$169.65'),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),
            const Text(
              'EMA 9 Entry + EMA 50 Auto SL Engine',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.bold,
                color: Colors.white,
              ),
            ),
            const SizedBox(height: 12),
            SwitchListTile(
              title: const Text('Auto Trading (EA Active)'),
              subtitle: Text(
                autoTrading
                    ? 'Executing EMA 9 Entry / EMA 50 SL ($positionsPerTrade pos)'
                    : 'Paused',
              ),
              value: autoTrading,
              activeThumbColor: const Color(0xFFD4AF37),
              onChanged: (val) {
                setState(() {
                  autoTrading = val;
                });
              },
            ),
            SwitchListTile(
              title: const Text('Auto Lot & Account Manager'),
              subtitle: const Text('Dynamic 1% risk sizing & 1:2 Auto TP'),
              value: autoLot && autoSlTp,
              activeThumbColor: const Color(0xFFD4AF37),
              onChanged: (val) {
                setState(() {
                  autoLot = val;
                  autoSlTp = val;
                });
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildMetric(String label, String value) {
    return Column(
      children: [
        Text(label, style: const TextStyle(color: Colors.grey, fontSize: 12)),
        const SizedBox(height: 4),
        Text(
          value,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.bold,
            fontSize: 16,
          ),
        ),
      ],
    );
  }
}
