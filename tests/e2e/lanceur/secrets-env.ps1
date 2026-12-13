# Lit une valeur d'un fichier env (NOM=valeur), tenu hors du dépôt ou ignoré par Git. La valeur n'est jamais affichée.
function Get-Secret([string]$fichier, [string]$nom) {
    if (-not $fichier -or -not (Test-Path -LiteralPath $fichier)) {
        throw "$nom manque : donner -Secrets <fichier env> contenant $nom=…"
    }
    foreach ($ligne in Get-Content -LiteralPath $fichier) {
        if ($ligne -match "^\s*(?:export\s+)?$([regex]::Escape($nom))=(.*)$") {
            $valeur = $Matches[1]
            if ($valeur -match '^"(.*)"$' -or $valeur -match "^'(.*)'$") { $valeur = $Matches[1] }
            if ($valeur) { return $valeur }
        }
    }
    throw "$nom manque dans $fichier"
}
