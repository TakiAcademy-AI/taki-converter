; Bộ cài Windows cho TAKI CONVERTER (Inno Setup 6).
;
;   iscc /DAppVersion=1.0.0 /DSourceDir=..\dist\taki-converter /DOutDir=..\out packaging\windows\taki-converter.iss
;
; Mặc định cài cho người dùng hiện tại (không cần quyền quản trị); có thể chọn cài cho mọi người dùng.
; Dữ liệu người dùng (preset, lịch sử, cài đặt) nằm ngoài thư mục cài nên được giữ khi nâng cấp hoặc gỡ.

#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\dist\taki-converter"
#endif
#ifndef OutDir
  #define OutDir "..\out"
#endif

[Setup]
AppId={{6E0B7C1E-2B7D-4C1B-9F0A-7A4D2C3B5E11}
AppName=TAKI Converter
AppVersion={#AppVersion}
AppVerName=TAKI Converter {#AppVersion}
AppPublisher=TAKI
DefaultDirName={autopf}\TAKI Converter
DefaultGroupName=TAKI Converter
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutDir}
OutputBaseFilename=TAKI-Converter-{#AppVersion}-Windows-x64-Setup
SetupIconFile=..\icons\taki.ico
UninstallDisplayIcon={app}\TAKI Converter.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ChangesEnvironment=yes
CloseApplications=yes

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
en.DesktopIcon=Tạo biểu tượng trên màn hình
en.AddToPath=Thêm lệnh taki-converter vào PATH (dùng CLI)
en.LaunchApp=Mở TAKI Converter
en.Extra=Tùy chọn thêm:

[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopIcon}"; GroupDescription: "{cm:Extra}"
Name: "addtopath"; Description: "{cm:AddToPath}"; GroupDescription: "{cm:Extra}"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\..\scripts\install_engines.ps1"; DestDir: "{app}\tools"; Flags: ignoreversion

[Icons]
Name: "{group}\TAKI Converter"; Filename: "{app}\TAKI Converter.exe"
Name: "{group}\Cài engine (LibreOffice, Tesseract, Pandoc, Ghostscript)"; Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\tools\install_engines.ps1"""
Name: "{group}\Gỡ TAKI Converter"; Filename: "{uninstallexe}"
Name: "{autodesktop}\TAKI Converter"; Filename: "{app}\TAKI Converter.exe"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Environment"; ValueType: expandsz; ValueName: "Path"; ValueData: "{olddata};{app}"; \
  Tasks: addtopath; Check: NeedsAddPath(ExpandConstant('{app}')) and not IsAdminInstallMode
Root: HKLM; Subkey: "SYSTEM\CurrentControlSet\Control\Session Manager\Environment"; ValueType: expandsz; ValueName: "Path"; \
  ValueData: "{olddata};{app}"; Tasks: addtopath; Check: NeedsAddPath(ExpandConstant('{app}')) and IsAdminInstallMode

[Run]
Filename: "{app}\TAKI Converter.exe"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[Code]
function NeedsAddPath(Dir: string): Boolean;
var
  Paths: string;
begin
  if IsAdminInstallMode then
  begin
    if not RegQueryStringValue(HKLM, 'SYSTEM\CurrentControlSet\Control\Session Manager\Environment', 'Path', Paths) then
      Paths := '';
  end
  else if not RegQueryStringValue(HKCU, 'Environment', 'Path', Paths) then
    Paths := '';
  Result := Pos(';' + Uppercase(Dir) + ';', ';' + Uppercase(Paths) + ';') = 0;
end;
