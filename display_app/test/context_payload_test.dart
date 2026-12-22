import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:mirrorial_display/services/backend_client.dart';
import 'package:mirrorial_display/services/context_service.dart';
import 'package:mirrorial_display/widgets/stale_badge.dart';

void main() {
  setUpAll(() async {
    // main() does this at app start; the formatting helpers need it.
    await initializeDateFormatting('en');
    await initializeDateFormatting('de');
  });

  final now = DateTime(2026, 3, 17, 13);

  test('a backend of the last release sends only the old brief: no card, no crash, and the birthday', () {
    final snapshot = ContextSnapshot.fromJson({
      'updatedAt': '2026-04-10T07:00:00.000Z',
      'brief': {
        'headline': 'Heute',
        'bullets': ['Eins'],
        'householdView': 'Zwei',
        'items': [],
        'source': 'llm',
      },
      'activeTrip': {'destination': 'Berlin'},
      'birthdayContext': {'memberId': 'm1', 'memberName': 'Mia', 'isToday': true, 'turning': 9, 'allowAgeReveal': true},
    }, answeredAt: now);
    expect(snapshot.card.isEmpty, isTrue);
    expect(snapshot.birthdayContext?.memberName, 'Mia');
    expect(snapshot.birthdayContext?.turning, 9);
  });

  test('a confirmed answer keeps its content and gets the new time', () {
    final snapshot = ContextSnapshot.fromJson({
      'card': {'lines': [], 'note': 'Heute: Karfreitag'},
    }, answeredAt: now);
    final confirmed = snapshot.confirmedAt(now.add(const Duration(minutes: 1)));
    expect(confirmed.card, same(snapshot.card));
    expect(confirmed.answeredAt, now.add(const Duration(minutes: 1)));
  });

  test('the stale label names the time of the last good data, or says there is no connection', () {
    expect(staleLabel(StaleInfo(DateTime(2026, 4, 10, 9, 15)), 'de', use24HourFormat: true), 'Stand 09:15');
    expect(staleLabel(StaleInfo(DateTime(2026, 4, 10, 9, 15)), 'en', use24HourFormat: true), 'Data from 09:15');
    expect(staleLabel(const StaleInfo(null), 'de', use24HourFormat: true), 'Keine Verbindung');
    expect(staleLabel(const StaleInfo(null), 'en', use24HourFormat: true), 'No connection');
  });
}
