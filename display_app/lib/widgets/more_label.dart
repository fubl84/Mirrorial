import 'package:flutter/material.dart';

import '../services/display_preferences.dart';

/// "+2 more", for what has no room in a module.
class MoreLabel extends StatelessWidget {
  final int count;
  final String locale;

  const MoreLabel({super.key, required this.count, required this.locale});

  @override
  Widget build(BuildContext context) => Text(
        '+$count ${translateDisplayLabel('more', locale)}',
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Colors.white54),
      );
}
