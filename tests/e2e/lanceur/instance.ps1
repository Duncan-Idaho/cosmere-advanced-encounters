#Requires -Version 7
<#
.SYNOPSIS
Instance Foundry de test, jetable : lancer, arreter, supprimer, etat, racine.
.DESCRIPTION
lancer : crée au besoin <racine>/instances/<nom> (dossier de données propre), y installe le système et les modules du
manifeste à leurs versions, lie le module en cours, démarre Foundry sur un port libre de 127.0.0.1, active la
licence, crée et ouvre un monde Cosmere. arreter : arrête le serveur par son pid. supprimer : arrête puis efface.
racine : écrit la racine retenue, où sont les instances.
Les données Foundry de l'humain ne sont ni lues ni écrites ; rien n'est écrit dans un dossier protégé
(chemins-proteges.ps1), et un module qui s'y trouve n'est pas lié.
.PARAMETER Module
Dossier(s) de module à lier (jonction) ; chacun contient module.json.
.PARAMETER Fork
id de fork(s) du manifeste à installer à la place de leur amont. Sans lui, seul l'amont est installé. Pour essayer
le code d'un clone, -Module.
.PARAMETER Secrets
Fichier env contenant FOUNDRY_LICENSE_KEY ; inutile quand la licence signée est déjà dans <racine>/licence.
.PARAMETER Racine
Dossier des instances, des paquets téléchargés, de Node, de la licence signée et des copies de Foundry. Par défaut la
variable d'environnement FOUNDRY_TEST_ROOT (du processus, sinon de l'utilisateur Windows), sinon
%LOCALAPPDATA%\foundry-test.
.PARAMETER Code
Dossier resources/app de la copie de Foundry. Par défaut <racine>/foundry/v<génération>/resources/app.
.PARAMETER Manifeste
Versions à installer : foundry.<génération>.node et references[] (id, depot, versions.<génération>.tag). Par défaut
manifeste.json à côté du script, sinon ../references.json.
.PARAMETER Source
Base des publications (les tests la remplacent par un dossier local).
#>
param(
    [Parameter(Mandatory, Position = 0)][ValidateSet('lancer', 'arreter', 'supprimer', 'etat', 'racine')][string]$Action,
    [string]$Nom = 'test',
    [ValidatePattern('^\d+$')][string]$Generation = '13',
    [string[]]$Module = @(),
    [string[]]$Fork = @(),
    [string]$Secrets,
    # Exécutable Node imposé. Sans lui : le Node portable de la version foundry.<génération>.node du manifeste.
    [string]$Node,
    [int]$Port = 0,
    [string]$Monde = 'essai',
    [string]$Racine,
    [string]$Code,
    [string]$Manifeste,
    [string]$Source = 'https://github.com'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
. (Join-Path $PSScriptRoot 'secrets-env.ps1')
. (Join-Path $PSScriptRoot 'node-portable.ps1')
. (Join-Path $PSScriptRoot 'chemins-proteges.ps1')

if (-not $Racine) { $Racine = Get-Reglage 'FOUNDRY_TEST_ROOT' }
if (-not $Racine) { $Racine = Join-Path $env:LOCALAPPDATA 'foundry-test' }
if (-not $Manifeste) {
    $Manifeste = Join-Path $PSScriptRoot 'manifeste.json'
    if (-not (Test-Path -LiteralPath $Manifeste)) { $Manifeste = Join-Path (Split-Path $PSScriptRoot -Parent) 'references.json' }
}

$motifNom = '^[A-Za-z0-9][\w.-]*$'
if ($Nom -notmatch $motifNom) { throw "nom d'instance invalide : $Nom" }
if ($Monde -notmatch '^[a-z0-9][a-z0-9-]*$') { throw "nom de monde invalide : $Monde" }
$Racine = [IO.Path]::GetFullPath($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Racine))
# Foundry coupe --dataPath au premier « = ».
if ($Racine.Contains('=')) { throw '-Racine ne peut pas contenir « = »' }

$instance = Join-Path $Racine 'instances' $Nom
$donnees = Join-Path $instance 'donnees'
$fiche = Join-Path $instance 'instance.json'
$licenceCache = Join-Path $Racine "licence/v$Generation/license.json"
# Chaque dossier où le script écrit : une jonction sous la racine ne doit pas mener ailleurs.
foreach ($chemin in $Racine, $instance, $donnees, (Join-Path $Racine 'paquets'), (Join-Path $Racine 'node'), $licenceCache) {
    Assert-Ecriture $chemin
}
# Foundry écrit dans un module lié (compendiums).
foreach ($dossier in $Module) { Assert-Ecriture $dossier }

# Le processus de la fiche, seulement si c'est bien celui qu'on a lancé (un pid se réemploie).
function Get-Serveur {
    if (-not (Test-Path -LiteralPath $fiche)) { return }
    $etat = Get-Content -LiteralPath $fiche -Raw | ConvertFrom-Json -DateKind String
    $processus = Get-Process -Id $etat.pid -ErrorAction SilentlyContinue
    if ($processus -and $processus.StartTime.ToUniversalTime().ToString('o') -eq $etat.debut) {
        [pscustomobject]@{ Processus = $processus; Port = $etat.port }
    }
}

function Stop-Instance {
    $serveur = Get-Serveur
    if ($serveur) {
        $serveur.Processus.Kill()
        $serveur.Processus.WaitForExit(10000) | Out-Null
        Write-Host "Serveur arrêté (pid $($serveur.Processus.Id))"
    }
    Remove-Item -LiteralPath $fiche -ErrorAction SilentlyContinue
}

function Receive-Fichier([string]$adresse, [string]$cible) {
    if ($Source -match '^https://') { Invoke-WebRequest $adresse -OutFile $cible } else { Copy-Item -LiteralPath $adresse $cible }
}

# Identifiant Foundry d'une référence : celui du dossier où elle s'installe (un fork garde celui de l'amont).
function Get-IdFoundry($reference) { $reference.id_foundry ?? $reference.id }

# Un seul module par identifiant Foundry : l'amont, ou le fork demandé par -Fork.
function Select-References($references, [string[]]$lies) {
    $choisis = @(foreach ($nom in $Fork) {
            $reference = $references | Where-Object { $_.id -ceq $nom -and $_.fork_de }
            if (-not $reference) { throw "-Fork $nom : ce n'est pas un fork du manifeste" }
            if (-not $reference.versions.$Generation) { throw "-Fork $nom : aucune version pour Foundry $Generation (lier un clone par -Module)" }
            if ((Get-IdFoundry $reference) -in $lies) { throw "-Fork $nom : un module lié par -Module porte déjà son identifiant" }
            $reference
        })
    $pris = @($choisis | ForEach-Object { Get-IdFoundry $_ })
    if ($pris.Count -ne @($pris | Sort-Object -Unique).Count) { throw '-Fork : deux forks du même module' }
    foreach ($reference in $references) {
        if ($reference.id -cin $Fork) { $reference }
        elseif (-not $reference.fork_de -and (Get-IdFoundry $reference) -notin $pris) { $reference }
    }
}

# Télécharge (une fois) la publication d'une référence ; rend son zip et son manifeste.
function Get-Publication($reference, [string]$tag) {
    if ($reference.id -notmatch $motifNom -or (Get-IdFoundry $reference) -notmatch $motifNom -or $reference.depot -notmatch '^[\w-][\w.-]*/[\w-][\w.-]*$' -or $tag -notmatch '^\w[\w.+-]*$') {
        throw "entrée invalide dans le manifeste : $($reference.id)"
    }
    $base = "$($Source.TrimEnd('/', '\'))/$($reference.depot)/releases/download/$tag"
    $dossier = Join-Path $Racine 'paquets' $reference.id $tag
    $zip = Join-Path $dossier 'paquet.zip'
    New-Item -ItemType Directory -Force $dossier | Out-Null
    $type = foreach ($candidat in 'system', 'module') { if (Test-Path (Join-Path $dossier "$candidat.json")) { $candidat } }
    if (-not $type -or -not (Test-Path $zip)) {
        $type = $null
        foreach ($candidat in 'system', 'module') {
            try { Receive-Fichier "$base/$candidat.json" (Join-Path $dossier "$candidat.json"); $type = $candidat; break } catch {}
        }
        if (-not $type) { throw "$($reference.id) $tag : ni system.json ni module.json dans la publication" }
        $adresse = (Get-Content (Join-Path $dossier "$type.json") -Raw | ConvertFrom-Json).download
        # Le zip doit venir de la publication visée, pas d'un lien « latest » ni d'un autre dépôt.
        if (-not "$adresse".StartsWith("$base/")) { throw "$($reference.id) $tag : le manifeste télécharge ailleurs ($adresse)" }
        Receive-Fichier $adresse "$zip.part"
        Move-Item "$zip.part" $zip -Force
    }
    [pscustomobject]@{
        Id        = Get-IdFoundry $reference
        Type      = $type
        Zip       = $zip
        Manifeste = Get-Content (Join-Path $dossier "$type.json") -Raw | ConvertFrom-Json
    }
}

function Get-IdModule([string]$dossier) {
    $source = (Resolve-Path -LiteralPath $dossier).ProviderPath
    $id = (Get-Content -LiteralPath (Join-Path $source 'module.json') -Raw | ConvertFrom-Json).id
    if ($id -notmatch $motifNom) { throw "$source : id de module invalide" }
    $id
}

# Retire ce qui occupe la place d'un module ; d'une jonction, seulement le lien, jamais le contenu visé.
function Remove-Emplacement([string]$cible) {
    $element = Get-Item -LiteralPath $cible -Force -ErrorAction SilentlyContinue
    if ($element.LinkTarget) { [IO.Directory]::Delete($cible) }
    elseif ($element) { Remove-Item -LiteralPath $cible -Recurse -Force }
}

# $remplaces : identifiants Foundry des modules liés ; une référence de même identifiant n'est pas installée.
function Install-Dependances($references, [string[]]$remplaces) {
    $publications = foreach ($reference in $references) {
        $version = $reference.versions.$Generation
        if ($null -eq $version) { continue }
        if ((Get-IdFoundry $reference) -in $remplaces) { Write-Host "Référence $($reference.id) : remplacé par le module lié"; continue }
        Get-Publication $reference $version.tag
    }
    $systemes = @($publications | Where-Object Type -eq 'system' | ForEach-Object Id)
    foreach ($publication in $publications) {
        # Un module réservé à un système absent (Argon D&D 5e) n'a rien à faire dans l'instance.
        $exiges = @($publication.Manifeste.relationships.systems | ForEach-Object id)
        if ($publication.Type -eq 'module' -and $exiges -and -not ($exiges | Where-Object { $_ -in $systemes })) { continue }
        $cible = Join-Path $donnees "Data/$($publication.Type)s/$($publication.Id)"
        $marque = Join-Path $cible '.paquet-installe'
        # Un lien laissé par un lancement précédent n'est pas la référence, même s'il porte un marqueur.
        $lie = (Get-Item -LiteralPath $cible -Force -ErrorAction SilentlyContinue).LinkTarget
        if (-not $lie -and (Test-Path $marque) -and (Get-Content $marque -Raw).Trim() -eq $publication.Manifeste.download) { continue }
        Remove-Emplacement $cible
        New-Item -ItemType Directory -Force $cible | Out-Null
        # Le tar de Windows lit les zip ; celui de Git, parfois devant dans le PATH, non.
        & (Join-Path $env:SystemRoot 'System32' 'tar.exe') -xf $publication.Zip -C $cible
        if ($LASTEXITCODE) { throw "$($publication.Id) : extraction impossible" }
        if (-not (Test-Path (Join-Path $cible "$($publication.Type).json"))) {
            throw "$($publication.Id) : pas de $($publication.Type).json à la racine du zip"
        }
        Set-Content $marque $publication.Manifeste.download
        Write-Host "Installé : $($publication.Type) $($publication.Id) $($publication.Manifeste.version)"
    }
}

function Add-Lien([string]$dossier) {
    $source = (Resolve-Path -LiteralPath $dossier).ProviderPath
    $id = Get-IdModule $source
    $cible = Join-Path $donnees "Data/modules/$id"
    Remove-Emplacement $cible
    New-Item -ItemType Junction -Path $cible -Target $source | Out-Null
    Write-Host "Lié : module $id -> $source"
}

function Test-PortLibre([int]$numero) {
    -not ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | Where-Object Port -eq $numero)
}

function Start-Serveur([string]$application) {
    $numero = $Port
    if (-not $numero) {
        $numero = 30100
        while (-not (Test-PortLibre $numero)) { $numero++ }
    } elseif (-not (Test-PortLibre $numero)) { throw "le port $numero est pris" }

    # LOCALAPPDATA privé : si Foundry refusait --dataPath, son repli ne toucherait pas les données de l'humain.
    $appdata = Join-Path $instance 'appdata'
    New-Item -ItemType Directory -Force $appdata | Out-Null
    $journal = Join-Path $instance 'serveur.log'
    Set-Content -LiteralPath $journal -Value $null
    $preload = ([Uri](Join-Path $PSScriptRoot 'ecoute-locale.mjs')).AbsoluteUri
    $arguments = @('--import', $preload, "`"$(Join-Path $application 'main.mjs')`"", "`"--dataPath=$donnees`"", "--port=$numero",
        '--noupnp', '--noipdiscovery', '--noupdate', '--nobackups')
    # Ni -Redirect* ni -Environment : le serveur hériterait des tuyaux de l'appelant, qui attendrait alors son arrêt.
    # L'environnement passe donc par ce processus, et le préchargement écrit lui-même le journal.
    $environnement = @{ LOCALAPPDATA = $appdata; FOUNDRY_VTT_DATA_PATH = $donnees; FOUNDRY_TEST_LOG = $journal }
    $avant = @{}
    foreach ($variable in $environnement.Keys) {
        $avant[$variable] = [Environment]::GetEnvironmentVariable($variable)
        [Environment]::SetEnvironmentVariable($variable, $environnement[$variable])
    }
    try { $processus = Start-Process $Node -ArgumentList $arguments -PassThru -WindowStyle Hidden }
    finally { foreach ($variable in $avant.Keys) { [Environment]::SetEnvironmentVariable($variable, $avant[$variable]) } }
    @{ pid = $processus.Id; port = $numero; debut = $processus.StartTime.ToUniversalTime().ToString('o'); generation = $Generation } |
        ConvertTo-Json | Set-Content -LiteralPath $fiche

    $limite = (Get-Date).AddSeconds(90)
    while ($true) {
        if ($processus.HasExited) { throw "Foundry s'est arrêté au démarrage : voir $journal" }
        $ecoutes = @(Get-NetTCPConnection -State Listen -OwningProcess $processus.Id -ErrorAction SilentlyContinue)
        if ($ecoutes) { break }
        if ((Get-Date) -gt $limite) { throw "Foundry n'écoute pas après 90 s : voir $journal" }
        Start-Sleep -Milliseconds 300
    }
    if ($ecoutes | Where-Object LocalAddress -ne '127.0.0.1') { throw 'Foundry écoute hors de 127.0.0.1 : arrêté' }
    $attendu = $donnees.Replace('\', '/')
    if (-not (Get-Content -LiteralPath $journal -Raw).Contains("User Data Directory - `"$attendu`"")) {
        throw "Foundry n'a pas pris le dossier de données de l'instance : arrêté (voir $journal)"
    }
    $numero
}

# Les réponses de Foundry ne sont jamais affichées : la page de licence peut reprendre la clé.
function Invoke-Foundry([string]$chemin, $corps, [switch]$Json) {
    # Origin : Foundry 14 refuse les POST qui ne viennent pas de sa propre origine.
    $requete = @{ Uri = "$url$chemin"; WebSession = $session; TimeoutSec = 120; Headers = @{ Origin = $url } }
    if ($corps) {
        $requete.Method = 'Post'
        if ($Json) { $requete.Body = $corps | ConvertTo-Json; $requete.ContentType = 'application/json' }
        else { $requete.Body = $corps }
    }
    try { Invoke-WebRequest @requete } catch { throw "Foundry : $chemin a échoué (voir le journal de l'instance)" }
}

function Test-LicenceSignee {
    (Invoke-Foundry '/license').BaseResponse.RequestMessage.RequestUri.AbsolutePath -ne '/license'
}

function Enable-Licence {
    if (Test-LicenceSignee) { return }
    $licence = Join-Path $donnees 'Config/license.json'
    $cle = Get-Secret $Secrets 'FOUNDRY_LICENSE_KEY'
    Invoke-Foundry '/license' @{ licenseKey = $cle } | Out-Null
    # Accepte le contrat de licence de Foundry : la clé est celle de la personne qui lance.
    Invoke-Foundry '/license' @{ agree = 'on' } | Out-Null
    if (-not (Test-LicenceSignee)) { throw 'activation refusée : voir le journal de l''instance (clé, réseau)' }
    New-Item -ItemType Directory -Force (Split-Path $licenceCache) | Out-Null
    Copy-Item -LiteralPath $licence $licenceCache
    Write-Host 'Licence activée'
}

function Open-Monde {
    $statut = (Invoke-Foundry '/api/status').Content | ConvertFrom-Json
    if ($statut.active) { return $statut }
    # Sans système publié pour cette génération (Cosmere en V14), il n'y a pas de monde à ouvrir.
    if (-not (Test-Path (Join-Path $donnees 'Data/systems/cosmere-rpg/system.json'))) { return }
    if (-not (Test-Path (Join-Path $donnees "Data/worlds/$Monde/world.json"))) {
        $reponse = (Invoke-Foundry '/setup' @{ action = 'createWorld'; id = $Monde; title = $Monde; system = 'cosmere-rpg' } -Json).Content |
            ConvertFrom-Json
        if ($reponse.error) { throw "création du monde : $($reponse.error)" }
    }
    Invoke-Foundry '/setup' @{ action = 'launchWorld'; world = $Monde } -Json | Out-Null
    $limite = (Get-Date).AddSeconds(90)
    do {
        $statut = (Invoke-Foundry '/api/status').Content | ConvertFrom-Json
        if ($statut.active) { return $statut }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $limite)
    throw "le monde $Monde ne s'ouvre pas : voir $instance\serveur.log"
}

switch ($Action) {
    'racine' { $Racine }
    'etat' {
        $serveur = Get-Serveur
        if ($serveur) { Write-Host "$Nom : lancée, pid $($serveur.Processus.Id), http://127.0.0.1:$($serveur.Port)" }
        elseif (Test-Path $instance) { Write-Host "$Nom : arrêtée ($instance)" }
        else { Write-Host "$Nom : absente" }
    }
    'arreter' { Stop-Instance }
    'supprimer' {
        Stop-Instance
        if (-not (Test-Path -LiteralPath $instance)) { return }
        # Les jonctions d'abord, sans les suivre : le module lié reste intact.
        Get-ChildItem -LiteralPath (Join-Path $donnees 'Data/modules') -Force -ErrorAction SilentlyContinue |
            Where-Object LinkTarget | ForEach-Object { [IO.Directory]::Delete($_.FullName) }
        Remove-Item -LiteralPath $instance -Recurse -Force
        Write-Host "Instance supprimée : $instance"
    }
    'lancer' {
        $references = Get-Content -LiteralPath $Manifeste -Raw | ConvertFrom-Json
        if (-not $Code) { $Code = Join-Path $Racine "foundry/v$Generation/resources/app" }
        $Code = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Code)
        if (-not (Test-Path -LiteralPath (Join-Path $Code 'main.mjs'))) {
            throw "Foundry $Generation : pas de copie de Foundry dans $Code (variable FOUNDRY_TEST_ROOT, ou -Racine, ou -Code)"
        }
        if (-not $Node) {
            $version = $references.foundry.$Generation.node
            $Node = if ($version) { Get-NodePortable $version $Racine } else { 'node' }
        }
        $paquet = Join-Path $Code 'package.json'
        if ((Test-Path $paquet) -and (Get-Content $paquet -Raw | ConvertFrom-Json).engines.node -match '>=\s*(\d+\.\d+\.\d+)') {
            $exige = [version]$Matches[1]
            $presente = [version]((& $Node --version) -replace '^v')
            if ($presente -lt $exige) {
                throw "Foundry $Generation exige Node $exige, « $Node » est en $presente : donner -Node <chemin de node.exe>"
            }
        }
        $lies = @(foreach ($dossier in $Module) { Get-IdModule $dossier })
        $choisies = @(Select-References $references.references $lies)
        $serveur = Get-Serveur
        if ($serveur) {
            Write-Host "Déjà lancée (pid $($serveur.Processus.Id)) : http://127.0.0.1:$($serveur.Port)"
            return
        }
        foreach ($dossier in 'Config', 'Data/systems', 'Data/modules', 'Data/worlds') {
            New-Item -ItemType Directory -Force (Join-Path $donnees $dossier) | Out-Null
        }
        $options = Join-Path $donnees 'Config/options.json'
        if (-not (Test-Path $options)) {
            @{ dataPath = $donnees.Replace('\', '/'); upnp = $false; telemetry = $false; language = 'en.core' } |
                ConvertTo-Json | Set-Content $options
        }
        $licence = Join-Path $donnees 'Config/license.json'
        if ((Test-Path $licenceCache) -and -not (Test-Path $licence)) { Copy-Item $licenceCache $licence }
        # Échouer avant de démarrer quand il n'y a rien pour activer.
        if (-not (Test-Path $licence)) { Get-Secret $Secrets 'FOUNDRY_LICENSE_KEY' | Out-Null }
        Install-Dependances $choisies $lies
        foreach ($dossier in $Module) { Add-Lien $dossier }
        try {
            $numero = Start-Serveur $Code
            $url = "http://127.0.0.1:$numero"
            $session = [Microsoft.PowerShell.Commands.WebRequestSession]::new()
            Enable-Licence
            $statut = Open-Monde
        } catch {
            Stop-Instance
            throw
        }
        $pidServeur = (Get-Serveur).Processus.Id
        if ($statut) {
            Write-Host "Instance $Nom (pid $pidServeur) : monde « $($statut.world) », système $($statut.system) $($statut.systemVersion)"
            Write-Host "Adresse : $url/join"
        } else {
            Write-Host "Instance $Nom (pid $pidServeur) : activée, mais aucun système cosmere-rpg pour Foundry $Generation : pas de monde"
            Write-Host "Adresse : $url/setup"
        }
    }
}
