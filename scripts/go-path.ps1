# Windows counterpart of go-path.sh, which explains why this is needed: prints
# PATH with mise.toml's pinned Go first and the mise shims dir removed.
$goDir = mise where go
if ($LASTEXITCODE -ne 0 -or -not $goDir) {
    [Console]::Error.WriteLine("go from mise.toml not installed: run 'mise install go'")
    exit 1
}
$rest = $env:PATH -split ';' | Where-Object { $_ -and $_ -notmatch '[\\/]mise[\\/]shims[\\/]?$' }
"$goDir\bin;" + ($rest -join ';')
