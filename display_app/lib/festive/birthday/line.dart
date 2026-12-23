/// The small line above the presents: whose birthday, and when.
typedef Line = ({String whose, String when});

Line lineOf(List<String> names, int days, String locale) {
  final isGerman = locale == 'de';
  return (
    whose: switch (names.where((name) => name.isNotEmpty).toList()) {
      [] => isGerman ? 'Geburtstag' : 'Birthday',
      final names when isGerman => '${_list([for (final name in names) _of(name)], 'und')} Geburtstag',
      final names => '${_list([for (final name in names) '$name’s'], 'and')} birthday',
    },
    when: switch (days) {
      0 => isGerman ? 'heute' : 'today',
      1 => isGerman ? 'morgen' : 'tomorrow',
      _ => isGerman ? 'in $days Tagen' : 'in $days days',
    },
  );
}

/// "Mias", but "Jonas’" and "Beatrice’".
String _of(String name) => RegExp(r'(?:s|ß|x|z|ce)$', caseSensitive: false).hasMatch(name) ? '$name’' : '${name}s';

String _list(List<String> parts, String and) => parts.length == 1 ? parts.single : '${parts.sublist(0, parts.length - 1).join(', ')} $and ${parts.last}';
