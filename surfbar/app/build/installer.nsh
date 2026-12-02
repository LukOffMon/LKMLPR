; Give the Windows taskbar back before SurfBar is removed (in case it was hidden).
!macro customUnInit
  IfFileExists "$INSTDIR\SurfBar.exe" 0 +2
    ExecWait '"$INSTDIR\SurfBar.exe" --restore-taskbar'
!macroend
