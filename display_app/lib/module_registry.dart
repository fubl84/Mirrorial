import 'package:flutter/material.dart';
import 'layout/layout_helpers.dart';
import 'widgets/modules/air_module.dart';
import 'widgets/modules/bins_module.dart';
import 'widgets/modules/clock_module.dart';
import 'widgets/modules/weather_module.dart';
import 'widgets/modules/ha_module.dart';
import 'widgets/modules/calendar_module.dart';
import 'widgets/modules/daily_brief_module.dart';
import 'widgets/modules/departures_module.dart';
import 'widgets/modules/hours_ahead_module.dart';
import 'widgets/modules/house_check_module.dart';
import 'widgets/modules/notes_module.dart';
import 'widgets/modules/travel_time_module.dart';

/// The central registry for all Mirrorial Modules.
/// To add a 3rd-party module:
/// 1. Import your module file above.
/// 2. Add a new switch case below matching your module's JSON 'type' name.
Widget buildModuleFromRegistry(
  String type,
  Map<String, dynamic> config, {
  ModuleLayoutData? layoutData,
  Map<String, dynamic>? rootConfig,
}) {
  switch (type) {
    case 'clock':
      return ClockModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
    case 'weather':
      return WeatherModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
    case 'home_assistant':
      return HomeAssistantModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
    case 'calendar':
      return CalendarModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
    case 'daily_brief':
      return DailyBriefModule(layoutData: layoutData);
    case 'travel_time':
      return TravelTimeModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
    case 'bins':
      return BinsModule(layoutData: layoutData, rootConfig: rootConfig);
    case 'hours_ahead':
      return HoursAheadModule(layoutData: layoutData, rootConfig: rootConfig);
    case 'air':
      return AirModule(config: config, rootConfig: rootConfig);
    case 'house_check':
      return HouseCheckModule(config: config, rootConfig: rootConfig);
    case 'notes':
      return NotesModule(layoutData: layoutData, rootConfig: rootConfig);
    case 'departures':
      return DeparturesModule(config: config, layoutData: layoutData, rootConfig: rootConfig);
      
    // -----------------------------------------
    // ADD 3RD-PARTY MODULES BELOW THIS LINE
    // case 'my_custom_module':
    //   return MyCustomModule(config: config);
    // -----------------------------------------
    
    default:
      return Center(
        child: Text(
          'Unknown Module: $type',
          style: const TextStyle(color: Colors.redAccent, fontSize: 12),
        ),
      );
  }
}
