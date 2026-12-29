import 'dart:math' as math;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../layout/layout_helpers.dart';
import '../../models/note.dart';
import '../../module_registry.dart';
import '../../services/day_scene.dart';
import '../../services/notes_service.dart';
import '../../services/slow_clock.dart';

class RotatingModuleContainer extends ConsumerStatefulWidget {
  final Map<String, dynamic> config;
  final ModuleLayoutData? layoutData;
  final Map<String, dynamic>? rootConfig;

  /// Puts the space and the frame around the page, by its type.
  final Widget Function(String type, Widget page) shell;

  const RotatingModuleContainer({
    super.key,
    required this.config,
    required this.shell,
    this.layoutData,
    this.rootConfig,
  });

  @override
  ConsumerState<RotatingModuleContainer> createState() => _RotatingModuleContainerState();
}

class _RotatingModuleContainerState extends ConsumerState<RotatingModuleContainer> {
  late final ValueListenable<double> _clock = ref.read(slowClockProvider).pace(2.5);
  late double _pageSince = _clock.value;
  final _progress = ValueNotifier(0.0); // of the page, in steps that can be seen on its dot
  int _activeIndex = 0;

  @override
  void initState() {
    super.initState();
    _clock.addListener(_turn);
  }

  @override
  void didUpdateWidget(covariant RotatingModuleContainer oldWidget) {
    super.didUpdateWidget(oldWidget);
    final before = _pagesOf(oldWidget), now = _pages;
    if (before.isEmpty || !before.any(_isNotes) && !now.any(_isNotes)) {
      if (_activeIndex >= now.length) _activeIndex = 0;
      return;
    }
    // A note comes and goes. The page that is seen stays, and a note that comes is seen at once.
    final active = before[_activeIndex % before.length]['id'], notes = now.indexWhere(_isNotes);
    final isNew = notes >= 0 && !before.any(_isNotes);
    final index = isNew ? notes : now.indexWhere((page) => page['id'] == active);
    if (index < 0 || isNew) _pageSince = _clock.value;
    _activeIndex = math.max(0, index);
  }

  static bool _isNotes(Map<String, dynamic> page) => page['type'] == 'notes';

  /// Another note has come while there was one already.
  void _onNotes(List<Note>? before, List<Note> now) {
    if (before == null || before.isEmpty || now.isEmpty || before.any((note) => note.id == now.first.id)) return;
    setState(() {
      _activeIndex = math.max(0, _pages.indexWhere(_isNotes));
      _pageSince = _clock.value;
    });
  }

  @override
  void dispose() {
    _clock.removeListener(_turn);
    _progress.dispose();
    super.dispose();
  }

  void _turn() {
    final progress = (_clock.value - _pageSince) / _rotationSeconds;
    if (progress >= 1) {
      _pageSince = _clock.value;
      _progress.value = 0;
      if (_pages.length > 1) {
        setState(() => _activeIndex = (_activeIndex + 1) % _pages.length);
      }
    } else {
      _progress.value = (progress * _RotatorPageIndicator.steps).floor() / _RotatorPageIndicator.steps;
    }
  }

  List<Map<String, dynamic>> get _pages => _pagesOf(widget);

  static List<Map<String, dynamic>> _pagesOf(RotatingModuleContainer widget) {
    final rawPages = (widget.config['modules'] as List? ?? [])
        .whereType<Map>()
        .map((entry) => entry.cast<String, dynamic>())
        .toList();

    return rawPages
        .take(3)
        .map((page) => {
              'id': page['id']?.toString() ?? 'rotator_page',
              'type': page['type']?.toString() ?? 'clock',
              'align': switch (page['align']?.toString()) {
                'start' => 'start',
                'center' => 'center',
                'end' => 'end',
                _ => 'stretch',
              },
              'config': (page['config'] as Map?)?.cast<String, dynamic>() ?? <String, dynamic>{},
            })
        .toList();
  }

  int get _rotationSeconds => ((widget.config['rotationSeconds'] as num?)?.toInt() ?? 10).clamp(3, 120);

  String get _animationType => switch (widget.config['animation']?.toString()) {
        'blend' => 'blend',
        'lift' => 'lift',
        'none' => 'none',
        _ => 'swipe',
      };

  @override
  Widget build(BuildContext context) {
    final pages = _pages;
    if (pages.isEmpty) {
      return const SizedBox.shrink();
    }
    if (pages.any(_isNotes)) ref.listen(visibleNotesProvider, _onNotes);
    final activePage = pages[_activeIndex % pages.length];
    final isStill = _animationType == 'none' || _isNotes(activePage) && ref.watch(daySceneProvider) == DayScene.night;
    final childLayoutData = widget.layoutData?.copyWith(
      align: activePage['align'] as String,
    );
    final activeChild = buildModuleFromRegistry(
      activePage['type']?.toString() ?? 'clock',
      activePage['config'] as Map<String, dynamic>? ?? <String, dynamic>{},
      layoutData: childLayoutData,
      rootConfig: widget.rootConfig,
    );

    return widget.shell(activePage['type'] as String, Stack(
      children: [
        Positioned.fill(
          child: Padding(
            padding: EdgeInsets.only(bottom: pages.length > 1 ? 22 : 0),
            child: AnimatedSwitcher(
              duration: isStill
                  ? Duration.zero
                  : const Duration(milliseconds: 420),
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              transitionBuilder: (child, animation) =>
                  _buildTransition(animation, child),
              layoutBuilder: (currentChild, previousChildren) => Stack(
                fit: StackFit.expand,
                children: [
                  ...previousChildren,
                  if (currentChild != null) currentChild,
                ],
              ),
              child: KeyedSubtree(
                key: ValueKey(activePage['id']),
                child: AlignedModule(align: activePage['align'] as String, child: activeChild),
              ),
            ),
          ),
        ),
        if (pages.length > 1 && !_isNotes(activePage)) // beside a note nothing moves
          Positioned(
            left: 0,
            right: 0,
            bottom: 6,
            child: IgnorePointer(
              child: ValueListenableBuilder(
                valueListenable: _progress,
                builder: (context, progress, _) => _RotatorPageIndicator(
                  count: pages.length,
                  activeIndex: _activeIndex,
                  progress: progress,
                ),
              ),
            ),
          ),
      ],
    ));
  }

  Widget _buildTransition(Animation<double> animation, Widget child) {
    switch (_animationType) {
      case 'blend':
        return FadeTransition(opacity: animation, child: child);
      case 'lift':
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.96, end: 1.0).animate(
              CurvedAnimation(parent: animation, curve: Curves.easeOutCubic),
            ),
            child: child,
          ),
        );
      case 'none':
        return child;
      case 'swipe':
      default:
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0.12, 0),
              end: Offset.zero,
            ).animate(CurvedAnimation(parent: animation, curve: Curves.easeOutCubic)),
            child: child,
          ),
        );
    }
  }
}

class _RotatorPageIndicator extends StatelessWidget {
  static const steps = 12; // the dot is 6 pixels wide inside its rim

  final int count;
  final int activeIndex;
  final double progress;

  const _RotatorPageIndicator({
    required this.count,
    required this.activeIndex,
    required this.progress,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(count, (index) {
        final isActive = index == activeIndex;
        return Container(
          margin: const EdgeInsets.symmetric(horizontal: 3),
          width: 8,
          height: 8,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(999),
            color: Colors.white.withValues(alpha: 0.06),
            border: Border.all(
              color: Colors.white.withValues(alpha: isActive ? 0.52 : 0.18),
            ),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(999),
            child: Align(
              alignment: Alignment.centerLeft,
              child: FractionallySizedBox(
                widthFactor: isActive ? progress.clamp(0.0, 1.0) : 0,
                child: Container(
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.82),
                    borderRadius: BorderRadius.circular(999),
                  ),
                ),
              ),
            ),
          ),
        );
      }),
    );
  }
}
