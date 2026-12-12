// Liste intégrée des actions qui déplacent leur auteur.
// Clé : sha256("cosmere-advanced-encounters/movement:" + item.system.id), en hexadécimal ; `texts` : empreintes des
// textes relus (préfixe du SHA-256 du texte, voir `textFingerprint`). Ni identifiant ni texte en clair : le contenu des
// actions est sous licence. Fichier généré hors dépôt depuis le relevé ; un essai vérifie qu'il ne contient que des
// empreintes. Une variante `{ feet: 0 }` en tête : identifiant partagé avec des actions qui ne déplacent pas.
import type { MovementEntries } from './engine';

export const BUILTIN_MOVEMENTS: Record<string, MovementEntries> = {
    '05af8744f5fe139b9cd3ecef91614cc57329b2a0848ee3a6a67407359cff15d1': { distance: { feet: 60 }, texts: ['c4d4454685df'] },
    '07a79106aa05143154e55b59e77b8ca7dd5dddab5106e971ea9cf9740173b077': { distance: { rate: 1 }, texts: ['a52b71761ad6'] },
    '0cfff6981fb36822840de345c5e9f0162f93baeb922a74429b35a271a626597f': { distance: { rate: 0.5 }, texts: ['ec30cf9084cb', 'b0062cff6954'] },
    '148753bf83888f7bd7f78b7bce23ae002d301a252e0d4776954c473cd29cf039': { distance: { rate: 1 }, ask: true, texts: ['a4a707523ac7'] },
    '198d915a78632574730875e106d2c29122cb2805dc1fe6f8c0bbd23ec4e9d598': [
        { distance: { rate: 1 }, texts: ['63abfd2b08a9', '8d9a3032b974', '113db1db2236'] },
        { distance: { feet: 40 }, texts: ['4aa0274304ce', '09f0f03a5e20'] },
    ],
    '1db126515c5126f20988744b6324a4fcc2e466086bc5e75786912b8814325b47': { distance: { feet: 10 }, texts: ['3294a9dc2e69'] },
    '1ee7c75b8367209932f1773b0cc29b48c032904cb3701131b83f5cfe3c852553': { distance: { feet: 5 }, texts: ['49ee2ee7b240', '316df0e49f65'] },
    '27c38a81eed06b16bb9074ec696360319f9eac1bf1f09efa23fd0838b1b81f02': [
        { distance: { feet: 0 } },
        { distance: { feet: 10 }, texts: ['e95eb9d29b70'] },
    ],
    '27f6305d98107c2bd60274e4bde7c9279c569ee6668268bf09d80a39ca2e6fea': { distance: { rate: 1 }, mode: 'fly', ask: true, texts: ['4e1110bdc08a', '9705b3300a7a'] },
    '2ed6958511c085d6388a11e7cc653d33179dfec4773fc1eef024eac265f7bd30': { distance: { rate: 0.5 }, texts: ['b279780e9fc9'] },
    '3e3abed1532df32d34e217ea0b9337048a13c32cc096db4cd42690218e4127c7': { ask: true, texts: ['acc0e0575309'] },
    '4bba146e9063457ee7191dd056170be4b1881bdaaa8f8fd414bbe58ad9291edd': { distance: { rate: 0.5 }, texts: ['b82f163b79e0', 'a1827a9ee360'] },
    '55d89f6a45ed3e2deb47ffe04a58e71b0baebc31c01e987df42270a8e5fa9119': { distance: { rate: 1 }, texts: ['fc268cc96335'] },
    '5be8c9e134f757c9ce6b37d8c62df64f9499d26771ed7bfa6cd5c556132d804c': { distance: { feet: 60 }, mode: 'fly', texts: ['816cc0dbc07b', 'd548bb08b692', '711668b433d3'] },
    '62c6157963667ae4eb54b5afd2b6bfe3074ed3c8fd6ca3df6502bd970ebc6240': { distance: { rate: 0.5 }, texts: ['7604a220a190', '2c584ce4dd07', '43f784b64b8b', 'ffbefe9446a6', 'b136c2dba425', '65bd1fcfdd53'] },
    '6526512677155221b9d47a954adfe17567a02fc56fcc0129390ce224402e5174': { ask: true, texts: ['92cc4ac223c1'] },
    '67bbc970fccf073750352a32da6c029271e82838f210497edb4261aa3f25b04b': { distance: { rate: 1 }, texts: ['9aae1b213c18'] },
    '6fa4ff3da4cc54bb314cfeb4660e5a985352773fcfdf09566320568d710a8b20': { distance: { feet: 10 }, texts: ['f9f126eb9c38', 'df263329cb25'] },
    '6fa623a362eedc0c65cbb16627fd4b7918277bee1f426f3d964deef32834ac7c': { distance: { rate: 1 }, texts: ['f99aa5bd795e', '2e87426fb773'] },
    '71b63a9ac680915398667b353dfe92eed0afda9feb0bc40214da75aa7c02a46a': { distance: { feet: 25 }, texts: ['9a46d2ca780e'] },
    '7c520090821de09a4e3385c92d8958aeaa558ed949e0975c2d4ae8ff050e2348': { ask: true, texts: ['884e7a9ba0e3', '2fec7bfca9dc'] },
    '83eafe42724419495487cc07f19881f5357c9389614ebffcc6568261d9fe83ba': { distance: { rate: 1 }, texts: ['1f8d64e7e1f5'] },
    '8ab48b83b7bfcf2e1b47e60c81b99d4e2c834b5ae08a1be7c9b022c49264226e': { distance: { rate: 1 }, texts: ['c9af3a5dcc8e'] },
    '8ab70aae773f530fee2feca5ad13cabd97d7fb2603b1a2ca46cfc1186c55bc45': [
        { distance: { feet: 0 } },
        { distance: { feet: 10 }, ask: true, texts: ['4ff410ed39c4', '9a61ad822349'] },
    ],
    '8e94fbd98e02ab7f32d4756bed4c8d8ecada9650a217e08deb7b76496483e89d': { ask: true, texts: ['4272d293b4d2', '6fcb9196ff9f', '365ae138d4d3', 'd92b001b8e6e'] },
    '8f86e5ec1c4724171d76275bd093e939a9786c0329fa8f7e4186dea2edcf7c19': { distance: { rate: 1 }, ask: true, texts: ['d2e24b4ee869'] },
    '8fdee8a69f6c68c79b700b7d8ea58cfcb7bcc9a0eb67068ba6f3444f32bc1d95': { ask: true, texts: ['579040b89fb9'] },
    '9dc4151e140c2fd2c90d3bf27b9c9f5c9e0e5bceb4b35dc936b2d7e07b38c65e': { distance: { feet: 10 }, texts: ['278847e272d9', '73ad10100174'] },
    'a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c': { distance: { rate: 1 }, texts: ['41a0033f695b', 'c8c463fdb1d8', '717922a5058a'] },
    'a516cc241aeab3d2882b277a99e5ea99a35e11ba1f6a8ffe479a107333a643de': [
        { distance: { rate: 0.5 }, texts: ['6ca54e825a32'] },
        { distance: { feet: 15 }, texts: ['026cef956a35'] },
        { distance: { rate: 1 }, texts: ['41846251879a'] },
    ],
    'a8534250ff0df0efea2433ddac6346981a37bd63e7d88cf66f94ada3ae82e494': { distance: { feet: 50 }, texts: ['d98d9c0c1f64'] },
    'ab1cd12b91d7f966b13d893bac13cff2a849eb6541dd887328a0d1760117f278': { distance: { rate: 1 }, texts: ['6102108c7f41'] },
    'aedb6ead6d4065d324093450c36328f6c43e956ad320bece8b420590990482f1': { distance: { rate: 0.5 }, texts: ['4380057b4c01', '4b6beecc78b6'] },
    'b2bc841fdde744858478c39131a231c879baa733541171d496792d8ed342d035': { distance: { feet: 15 }, texts: ['4b518b0bd398'] },
    'bfea2c87df9be2b9be4de9da650c5399f7b6e6f12c970c1187282e1e0102b5b2': [
        { distance: { feet: 0 } },
        { distance: { rate: 1 }, ask: true, texts: ['b2e8b98debe8'] },
    ],
    'c6516e65e21393095be78d0516885b415031501a051a8c706d7749d4e7d59f68': { distance: { rate: 0.25 }, texts: ['8a2c609eb999'] },
    'cce8367f5ea7376b9df9c07e56e8ad6dbcdfa0e6653fc9822812356018cf9616': { distance: { rate: 1 }, mode: 'walk', texts: ['1842e0400db3', '908462195340', 'a00960b4c13d', '4438825cb434'] },
    'cf59c62cc2bacd7143a96ad28e5f486ff6ab13af31af67b284b31f8190d410ed': { ask: true, texts: ['c07a363c9048', 'f1f9172616c7', 'b6dfee313350', '231bdc7454c5'] },
    'cf865fa0b653cb0b86ba607b865a9b29b66a5daa27c24708443ea7f3e66ad60c': { distance: { rate: 1 }, texts: ['9cd69233b41d'] },
    'd0d09d49f632c27a84c8c70decb2a3aff6226f9490998e6cdc1f0dffc429f6e8': { distance: { rate: 1 }, texts: ['ec0f50a7b3f5'] },
    'd27ab51ccd57d03b3a6f21da3f00d6fd335bcd58ad18e77b29e00109427ff1b2': { distance: { feet: 5 }, texts: ['f4383f169f2b', '45fdd19eac82', '712e41887531'] },
    'd4315b59dfcc845df879163c49df19f34417a5109075266bc2f5585799aa0b2e': [
        { distance: { feet: 0 } },
        { distance: { rate: 1 }, ask: true, texts: ['ba35b7826923'] },
    ],
    'e0123a6f0111b0f7ff96ae92469221a16718dfcc4eadfdfdd9f9b8f9721e8f64': { distance: { feet: 10 }, texts: ['c1093319d12d'] },
    'ea8c1a1468a419a5d8966987f8b26f970379a8ba98cdcc1210566d39915424fd': { distance: { feet: 40 }, ask: true, texts: ['78ed6fd49862'] },
    'ee0c468735279acf31cfa4656514aee824eebf58b41f4c965afd4a2e261e3e46': { distance: { rate: 1 }, texts: ['3587655ce6b7'] },
    'f0441b75b97682059d79f6675b8cf7fe75e427e2bac9d14bba81e7f5033029c0': { distance: { feet: 10 }, texts: ['ab29d912f99d', '2b57f9c10d51'] },
};
