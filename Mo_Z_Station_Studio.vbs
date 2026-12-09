Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
strDir = fso.GetParentFolderName(WScript.ScriptFullName)

' Ưu tiên dùng Electron đi kèm DaVinci Resolve (đã tối ưu và tương thích 100% với WorkflowIntegration)
strResolveElectron = "C:\Program Files\Blackmagic Design\DaVinci Resolve\Electron\electron.exe"

If fso.FileExists(strResolveElectron) Then
    strExe = strResolveElectron
Else
    strExe = "electron"
End If

strCmd = """" & strExe & """ """ & strDir & "\main.js"" --plugin-id=com.zstation.resolve.sfxfinder"
WshShell.CurrentDirectory = strDir
WshShell.Run strCmd, 0, False
