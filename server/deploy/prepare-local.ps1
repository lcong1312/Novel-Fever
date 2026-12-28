param(
    [string]$TunnelId = '292628e6-063b-46eb-8d69-b8aef4d14307',
    [string]$Hostname = 'novel.nexflow.click'
)
$ErrorActionPreference = 'Stop'
$serverRoot = Split-Path -Parent $PSScriptRoot
$runtimeRoot = Join-Path $serverRoot 'runtime'
New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null
$credentialSource = Join-Path $env:USERPROFILE ".cloudflared\$TunnelId.json"
$credentials = Join-Path $runtimeRoot 'tunnel-credentials.json'
Copy-Item -LiteralPath $credentialSource -Destination $credentials -Force
$nodePath = (Get-Command node.exe).Source
$connectorPath = (Get-Command cloudflared.exe).Source
@{ node = $nodePath; cloudflared = $connectorPath; tunnelId = $TunnelId; hostname = $Hostname } |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'local-config.json') -Encoding UTF8
$credentialYamlPath = $credentials.Replace('\', '/')
@"
tunnel: $TunnelId
credentials-file: $credentialYamlPath
ingress:
  - hostname: $Hostname
    service: http://127.0.0.1:8787
  - hostname: doctruyen.nexflow.click
    service: http://127.0.0.1:8787
  - service: http_status:404
"@ | Set-Content -LiteralPath (Join-Path $runtimeRoot 'tunnel.yml') -Encoding UTF8

# Restrict the two secret files to this user, administrators and SYSTEM.
foreach ($secret in @((Join-Path $serverRoot '.env'), $credentials)) {
    $acl = Get-Acl -LiteralPath $secret
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($sid in @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, 'S-1-5-18', 'S-1-5-32-544')) {
        $identity = New-Object Security.Principal.SecurityIdentifier($sid)
        $rule = New-Object Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $secret -AclObject $acl
}
& $connectorPath tunnel --config (Join-Path $runtimeRoot 'tunnel.yml') ingress validate
if ($LASTEXITCODE -ne 0) { throw 'Tunnel configuration validation failed.' }
Write-Output 'Prepared dedicated tunnel configuration and protected credentials.'
