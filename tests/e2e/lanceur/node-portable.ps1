# Node portable d'une version donnée, sous <racine>/node : le Node installé sur le poste n'entre pas en jeu.

# Rend le chemin de node.exe ; télécharge et vérifie l'archive officielle à la première demande.
function Get-NodePortable([string]$version, [string]$racine, [string]$source = 'https://nodejs.org/dist') {
    if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "version de Node invalide : $version" }
    $nom = "node-v$version-win-x64"
    $dossier = Join-Path $racine 'node'
    $exe = Join-Path $dossier $nom 'node.exe'
    if (Test-Path -LiteralPath $exe) { return $exe }

    # Dossier propre à cet essai : rien d'inachevé ni de non vérifié ne reste.
    $travail = Join-Path $dossier "$nom.$([guid]::NewGuid().ToString('N'))"
    New-Item -ItemType Directory -Force $travail | Out-Null
    try {
        foreach ($fichier in "$nom.zip", 'SHASUMS256.txt') {
            $adresse = "$($source.TrimEnd('/', '\'))/v$version/$fichier"
            $cible = Join-Path $travail $fichier
            if ($source -match '^https://') { Invoke-WebRequest $adresse -OutFile $cible } else { Copy-Item -LiteralPath $adresse $cible }
        }
        $zip = Join-Path $travail "$nom.zip"
        $attendue = Get-Content (Join-Path $travail 'SHASUMS256.txt') |
            Where-Object { $_ -match "^([0-9a-f]{64})\s+$([regex]::Escape("$nom.zip"))$" } | ForEach-Object { $Matches[1] }
        if (-not $attendue -or (Get-FileHash -LiteralPath $zip).Hash -ne $attendue) {
            throw "$nom.zip : la somme SHA256 ne correspond pas à SHASUMS256.txt"
        }
        & (Join-Path $env:SystemRoot 'System32' 'tar.exe') -xf $zip -C $travail
        if ($LASTEXITCODE) { throw "$nom.zip : extraction impossible" }
        Move-Item -LiteralPath (Join-Path $travail $nom) (Join-Path $dossier $nom)
    } finally {
        Remove-Item -LiteralPath $travail -Recurse -Force -ErrorAction SilentlyContinue
    }
    Write-Host "Node $version installé : $exe"
    $exe
}
