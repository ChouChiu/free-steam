#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\..\release\staging\win-unpacked"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\..\release\staging"
#endif
#ifndef OutputBaseFilename
  #define OutputBaseFilename "Free-Steam-Setup-" + MyAppVersion
#endif

[Setup]
AppId=io.freesteam.app
AppName=Free Steam
AppVersion={#MyAppVersion}
AppPublisher=ChouChiu
AppPublisherURL=https://github.com/ChouChiu/free-steam
AppSupportURL=https://github.com/ChouChiu/free-steam/issues
AppUpdatesURL=https://github.com/ChouChiu/free-steam/releases
DefaultDirName={autopf}\Free Steam
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename={#OutputBaseFilename}
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\Free Steam.exe
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Free Steam"; Filename: "{app}\Free Steam.exe"
Name: "{autodesktop}\Free Steam"; Filename: "{app}\Free Steam.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Free Steam.exe"; Description: "{cm:LaunchProgram,Free Steam}"; Flags: nowait postinstall skipifsilent
