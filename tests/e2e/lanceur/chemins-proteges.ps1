# Garde d'écriture : rien n'est écrit sous les données Foundry de la machine (%LOCALAPPDATA%\FoundryVTT : mondes,
# modules, licence), ni sous les dossiers propres à la machine (installations de jeu, sources) donnés par la variable
# d'environnement FOUNDRY_TEST_PROTECTED (séparés par « ; »), ni sous ceux d'un fichier chemins-proteges-poste.txt posé
# à côté de ce script (un par ligne).

# Variable d'environnement : celle du processus, sinon celle de l'utilisateur Windows (un processus lancé avant qu'elle
# soit posée ne l'a pas reçue).
function Get-Reglage([string]$nom) {
    [Environment]::GetEnvironmentVariable($nom) ?? [Environment]::GetEnvironmentVariable($nom, 'User')
}

# Chemin absolu, jonctions et liens symboliques suivis (pour la partie qui existe déjà).
function Resolve-Chemin([string]$chemin) {
    $complet = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($chemin))
    $resolu = [IO.Path]::GetPathRoot($complet)
    foreach ($partie in $complet.Substring($resolu.Length) -split '[\\/]' | Where-Object { $_ }) {
        $resolu = Join-Path $resolu $partie
        $element = Get-Item -LiteralPath $resolu -Force -ErrorAction SilentlyContinue
        if ($element.LinkTarget) { $resolu = Resolve-Chemin $element.ResolveLinkTarget($true).FullName }
    }
    $resolu
}

# Rend le dossier protégé qui contient le chemin, ou rien. -Autres ajoute des dossiers à la liste.
function Test-DossierProtege([string]$chemin, [string[]]$Autres = @()) {
    # La variable d'environnement et le dossier que Windows connaît : changer l'une ne lève pas la garde sur l'autre.
    $profils = @($env:LOCALAPPDATA, [Environment]::GetFolderPath('LocalApplicationData')) | Where-Object { $_ }
    $poste = Join-Path $PSScriptRoot 'chemins-proteges-poste.txt'
    $machine = @(Get-Reglage 'FOUNDRY_TEST_PROTECTED') -split ';'
    if (Test-Path -LiteralPath $poste) { $machine += Get-Content -LiteralPath $poste }
    $proteges = @($profils | ForEach-Object { Join-Path $_ 'FoundryVTT' }) + @($machine | ForEach-Object { "$_".Trim() } | Where-Object { $_ }) + $Autres
    $cible = (Resolve-Chemin $chemin).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
    foreach ($dossier in $proteges) {
        $interdit = (Resolve-Chemin $dossier).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
        if ($cible.StartsWith($interdit, [StringComparison]::OrdinalIgnoreCase)) { return $dossier }
    }
}

function Assert-Ecriture([string]$chemin, [string[]]$Autres = @()) {
    $dossier = Test-DossierProtege $chemin $Autres
    if ($dossier) { throw "$chemin est dans un dossier protégé ($dossier) : rien n'y est écrit" }
}
