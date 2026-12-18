# Hängt für den Rundgang (Auftrag 40) im Lauf ein UI-Test-Ziel und die Sonde an App.xcodeproj
# und legt das Schema «Rundgang» an. Nur auf dem Runner, nach dem Archiv: die Änderung am
# Projekt wird nie eingecheckt, TestFlight und App Store bauen ohne sie.
#
#   ruby ziel-einrichten.rb <App.xcodeproj> <Ordner mit RundgangUITests.swift und RundgangSonde.m>
require 'xcodeproj'

projekt_pfad = ARGV.fetch(0)
quelle = File.expand_path(ARGV.fetch(1))

projekt = Xcodeproj::Project.open(projekt_pfad)
app = projekt.targets.find { |t| t.name == 'App' } or abort('Ziel App fehlt')
abort('Ziel RundgangUITests gibt es schon') if projekt.targets.any? { |t| t.name == 'RundgangUITests' }

gruppe = projekt.main_group.new_group('Rundgang', quelle, '<absolute>')

ziel = projekt.new_target(:ui_test_bundle, 'RundgangUITests', :ios, '18.0', nil, :swift)
ziel.add_file_references([gruppe.new_reference(File.join(quelle, 'RundgangUITests.swift'), '<absolute>')])
ziel.add_dependency(app)
ziel.build_configurations.each do |konfig|
  s = konfig.build_settings
  s['TEST_TARGET_NAME'] = 'App'
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'ch.spacemedia.app.rundgang'
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['GENERATE_INFOPLIST_FILE'] = 'YES'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '18.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['DEVELOPMENT_TEAM'] = ''
end

# Sonde: liest feste Merkmale der Seite für den Test (RundgangSonde.m), nur in diesem Build
app.add_file_references([gruppe.new_reference(File.join(quelle, 'RundgangSonde.m'), '<absolute>')])

projekt.save

schema = Xcodeproj::XCScheme.new
schema.add_build_target(app)
schema.add_test_target(ziel)
schema.set_launch_target(app)
schema.save_as(projekt_pfad, 'Rundgang', true)
puts 'Ziel RundgangUITests und Schema Rundgang angelegt'
