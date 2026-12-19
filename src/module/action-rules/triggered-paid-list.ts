// Premières actions dont l'action déclenchée garde son coût : l'autre action est le déclencheur du talent (une
// action qu'on paie, que le talent modifie), pas sa conséquence.
// Clé : sha256("cosmere-advanced-encounters/triggered-paid:" + item.system.id) de la **première** action. Ni
// identifiant ni texte en clair : le contenu des actions est sous licence. Relevé hors dépôt sur le système 3.1.2,
// Stormlight Handbook 3.0.1, Mistborn Handbook et les deux World Guides ; à relire quand le contenu change.
export const TRIGGERED_PAID: ReadonlySet<string> = new Set([
    'c6c1473faeb35a66962bc957e0ed0589f1c8efaaaef4f447ed58781c54662883',
    'a0c67045743bb30643999ebbd5e4259ce368a05324bd53365d14d3b8c98ba440',
    'bceb0c9ae9649f2516e86cf61de6b5b6ab2ba4a51e399820b4f0ea2d7c9083bc',
    'bc8da30c7a6e8c1b1e9aec2faae22a3e5eb41e3076945ba5b206206e6adc51d9',
]);
