import 'package:flutter_test/flutter_test.dart';
import 'package:mirrorial_display/models/brief_card.dart';

void main() {
  final now = DateTime(2026, 3, 17, 13);
  String iso(DateTime time) => time.toUtc().toIso8601String();
  DateTime after(int minutes) => now.add(Duration(minutes: minutes));

  Map<String, dynamic> line([Map<String, dynamic> changes = const {}]) => {
        'key': 'leave:d11',
        'tone': 'normal',
        'when': {'day': '', 'time': '15:00'},
        'main': 'Kinderarzt Ben U8',
        'detail': ['Los um 14:33', 'Bus 4 um 14:39', 'Regen ab 14 Uhr'],
        'until': iso(after(120)),
        'liveUntil': iso(after(10)),
        ...changes,
      };
  BriefCard card(List<Object?> lines, {Object? note}) => BriefCard.fromJson({'lines': lines, 'note': note});
  BriefLine only(Map<String, dynamic> changes) => card([line(changes)]).lines.single;

  test('reads the card of the backend', () {
    final read = card([line(), line({'tone': 'act', 'when': {'day': 'Morgen', 'time': '19:00'}})], note: 'Tante Rosi hat heute Geburtstag');
    expect(read.lines.map((line) => line.act), [false, true]);
    expect(read.lines.map((line) => (line.day, line.time)), [('', '15:00'), ('Morgen', '19:00')]);
    expect(read.lines.first.main, 'Kinderarzt Ben U8');
    expect(read.lines.first.detail, ['Los um 14:33', 'Bus 4 um 14:39', 'Regen ab 14 Uhr']);
    expect(read.note, 'Tante Rosi hat heute Geburtstag');
  });

  test('fields of a newer backend are ignored', () {
    final read = BriefCard.fromJson({'lines': [line({'icon': 'bus'})], 'note': null, 'theme': 'dark'});
    expect(read.lines, hasLength(1));
  });

  test('a payload without a card, or with one that is no card, is an empty card', () {
    for (final json in [null, 'card', 7, [], {}, {'lines': null, 'note': null}, {'lines': 'x', 'note': 3}, {'lines': [], 'note': ' '}]) {
      expect(BriefCard.fromJson(json).isEmpty, isTrue, reason: '$json');
    }
  });

  test('a line with a part that is missing or of another kind is left out, the others stay', () {
    final broken = [
      null,
      'text',
      line({'key': null}),
      line({'tone': 1}),
      line({'main': ' '}),
      line({'main': null}),
      line({'when': '15:00'}),
      line({'when': {'time': '15:00'}}),
      line({'detail': 'Los um 14:33'}),
      line({'detail': ['Los um 14:33', null]}),
      line({'until': null}),
      line({'until': 'soon'}),
      line({'liveUntil': 'soon'}),
    ];
    expect(card([...broken, line()]).lines, hasLength(1));
  });

  group('what is still true', () {
    BriefCard at(BriefCard card, DateTime time) => card.at(time, answeredAt: now);

    test('a line goes when it is over', () {
      final both = card([line({'until': iso(after(60))}), line({'key': 'other'})]);
      expect(at(both, after(59)).lines, hasLength(2));
      expect(at(both, after(60)).lines.single.key, 'other');
    });

    test('the detail goes when its live value is too old, the line stays', () {
      final both = card([line(), line({'key': 'other', 'liveUntil': null})]);
      expect(at(both, after(9)).lines.map((line) => line.detail.length), [3, 3]);
      expect(at(both, after(10)).lines.map((line) => line.detail.length), [0, 3]);
    });

    test('everything goes after two hours without an answer', () {
      final late = card([line({'until': iso(after(600)), 'liveUntil': null})]);
      expect(at(late, after(119)).isEmpty, isFalse);
      expect(at(late, after(120)).isEmpty, isTrue);
      expect(late.at(after(120), answeredAt: after(60)).isEmpty, isFalse, reason: 'the backend has answered since');
    });

    test('everything goes at midnight, because "tomorrow" then means another day', () {
      final evening = DateTime(2026, 3, 17, 23, 30);
      final tomorrow = card([line({'when': {'day': 'Morgen', 'time': '06:45'}, 'until': iso(DateTime(2026, 3, 18, 6, 45)), 'liveUntil': null})]);
      expect(tomorrow.at(DateTime(2026, 3, 17, 23, 59), answeredAt: evening).lines, hasLength(1));
      expect(tomorrow.at(DateTime(2026, 3, 18), answeredAt: evening).isEmpty, isTrue);
    });

    test('the note goes after five minutes without an answer: it can tell the time in New York', () {
      final away = card([], note: 'Lena ist in New York, zurück Freitag, dort ist es 08:00');
      expect(at(away, after(4)).note, isNotNull);
      expect(at(away, after(5)).isEmpty, isTrue);
    });
  });

  test('the next change is the first moment at which something goes', () {
    final read = card([line(), line({'key': 'other', 'until': iso(after(30)), 'liveUntil': null})], note: 'Heute: Karfreitag');
    var time = now;
    final changes = <int>[];
    for (DateTime? next; (next = read.nextChange(time, answeredAt: now)) != null;) {
      expect(read.at(next!, answeredAt: now), isNot(read.at(time, answeredAt: now)));
      expect(read.at(next.subtract(const Duration(seconds: 1)), answeredAt: now), read.at(time, answeredAt: now));
      changes.add(next.difference(now).inMinutes);
      time = next;
    }
    expect(changes, [5, 10, 30, 120]);
    expect(BriefCard.empty.nextChange(now, answeredAt: now), isNull);
  });

  test('two cards with the same words and ends are the same card', () {
    expect(card([line()], note: 'x'), card([line()], note: 'x'));
    expect(card([line()], note: 'x').hashCode, card([line()], note: 'x').hashCode);
    expect(card([line()]), isNot(card([line()], note: 'x')));
    for (final change in <Map<String, dynamic>>[
      {'key': 'x'},
      {'tone': 'act'},
      {'when': {'day': 'Morgen', 'time': '15:00'}},
      {'when': {'day': '', 'time': '15:30'}},
      {'main': 'x'},
      {'detail': ['x']},
      {'until': iso(after(121))},
      {'liveUntil': null},
    ]) {
      expect(only(change), isNot(only({})), reason: '$change');
    }
  });
}
