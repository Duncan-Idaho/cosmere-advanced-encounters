// Préchargé par instance.ps1 (node --import) : tout serveur TCP du processus écoute sur 127.0.0.1 seulement.
// Foundry n'a pas d'option d'adresse d'écoute : sans cela, une instance de test serait visible du réseau.
import fs from "node:fs";
import net from "node:net";

// Sorties recopiées dans le journal de l'instance : le script ne redirige pas les flux du serveur.
const journal = process.env.FOUNDRY_TEST_LOG;
if (journal) {
  for (const flux of [process.stdout, process.stderr]) {
    flux.write = (texte, encodage, rappel) => {
      fs.appendFileSync(journal, texte);
      (typeof encodage === "function" ? encodage : rappel)?.();
      return true;
    };
  }
}

const hote = "127.0.0.1";
const ecouter = net.Server.prototype.listen;

net.Server.prototype.listen = function (...args) {
  const [premier] = args;
  if (typeof premier === "object" && premier !== null) {
    if (premier.port === undefined) throw new Error("écoute locale : forme de listen() non prise en charge");
    args[0] = { ...premier, host: hote };
  } else if (typeof premier === "number" || /^\d+$/.test(premier)) {
    if (typeof args[1] === "string") args[1] = hote;
    else args.splice(1, 0, hote);
  }
  return ecouter.apply(this, args);
};
