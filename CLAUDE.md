# CLAUDE.md — Cyber-boats

Jeu de course de bateaux multijoueur (3 joueurs) on-chain sur **Sepolia**, avec données confidentielles via **Zama FHEVM** et une monnaie de jeu confidentielle **GOLD (ERC-7984)**. Nom interne du token : « PlunderBound Gold » ; nom affiché du jeu : « Cyber-boats » (titre « CYBER-BOATS »).

## Architecture

```
cyber-boats/            ← racine du dépôt git (seul .gitattributes à la racine, pas de package.json racine)
├── hardhat/            ← smart contracts (fork du template zama-ai/fhevm-hardhat-template v0.4.1)
│   ├── contracts/      BoatRace.sol (jeu, V6), GoldToken.sol (ERC-7984), SealedRanking.sol (mini-test d'enchères),
│   │                   FHECounter.sol / Counter.sol (restes du template)
│   ├── deploy/         deploy_boatrace.ts (GoldToken + BoatRace + setMinter), deploy_sealed.ts, deploy.ts (FHECounter)
│   ├── test/           BoatRace.ts (mock), BoatRaceSepolia.ts, SealedRanking*.ts, FHECounter*.ts, Counter.ts
│   ├── tasks/          accounts.ts, FHECounter.ts
│   ├── .github/workflows/  CI du template (attention : placée dans hardhat/, donc NON exécutée par GitHub à la racine du repo)
│   └── hardhat.config.ts
└── web/                ← frontend React 19 + Vite 8 + TypeScript + Tailwind 4 + framer-motion + ethers v6
    └── src/
        ├── config.ts       adresses déployées (BoatRace, GoldToken), RPC public Sepolia, chainId
        ├── abi.ts          ABI human-readable minimale de BoatRace + ERC-7984 (à maintenir À LA MAIN)
        ├── chain.ts        JsonRpcProvider sur RPC public (lectures + envoi des tx du wallet de session)
        ├── useWallet.ts    wallet de session (pas de MetaMask), solde ETH, appel auto au robinet /api/fund
        ├── fhe.ts          client FHE : file de priorité (joueur avant IA) + RPC vers le worker
        ├── fhe.worker.ts   Web Worker qui exécute TOUT le relayer-sdk Zama (WASM TFHE/KMS, preuves ZK, userDecrypt, publicDecrypt)
        ├── fhe.protocol.ts types des messages page ↔ worker
        ├── components/DemoRace.tsx  course décorative sous l'accueil, la liste des salles et la salle d'attente
        ├── bots.ts / useBots.ts  joueurs IA (wallets de session générés dans le navigateur, pilotés par l'onglet hôte)
        ├── usePoll.ts      polling de l'état on-chain (pas d'abonnement aux events sauf useReplay)
        ├── useReplay.ts    rejoue les 3 tours d'un advanceTurns via les events TurnAdvanced
        ├── boats.ts / augments.ts / events.ts / types.ts   constantes miroir du contrat + labels de phases
        ├── screens/        Lobby (liste/crée/rejoint), Room (poll getRoom), WaitingRoom, Game (page de jeu)
        └── components/     BoatPicker, BidEvent (pirates + hackathon), RoulettePanel, StormEvent, GoldBar,
                            RaceBoard, Timeline, RewardTable, MyAugments, HowToPlay, Disclaimer, effets visuels
```

Seul backend : la fonction Vercel `web/api/fund.ts` (robinet de gas). Le frontend parle directement au contrat (lectures et écritures via RPC public, tx signées par le wallet de session) et au relayer/KMS Zama (via `@zama-fhe/relayer-sdk`, `SepoliaConfig`, `network: RPC_URL`).

## Mécaniques du jeu (BoatRace.sol V6)

- **Salles** : `createRoom` / `joinRoom` / `leaveRoom` (seulement en phase Joining). 3 joueurs par salle (`PLAYERS = 3`). Un wallet = une salle active à la fois (libéré si la salle est `Finished` ou inactive depuis `STALE_AFTER = 600 s`).
- **Démarrage** (3e joueur) : `gold.resetTo(joueur, startGold)` pour chacun → solde GOLD = exactement 50 + bonus permanent (l'ancien GOLD est brûlé). Compte à rebours `COUNTDOWN = 10 s`, puis `PICK_TIMEOUT = 150 s`.
- **Choix du bateau** (chiffré, simultané, doublons autorisés) : `chooseBoat(id, boatEnc, augEnc, proof)` en UNE tx avec les augmentations. Valeur invalide → Big Sail. Absents : `forceReveal` après deadline → Big Sail (valeur `0 + 4*seat` pour garder des handles distincts, retirée par `% 4`).
- **Bateaux** (id : nom front / vitesse m/tour) : 0 Big Sail « Neon Sail » 99 ; 1 Armored « Firewall » 94 (pirates −35 m au lieu de −90) ; 2 Merchant « Hash Trader » 88 (+3 GOLD mintés/tour) ; 3 Cannon « Pulse Cannon » 85 (repousse les autres de 10 m/tour).
- **Augmentations secrètes** (masque de bits chiffré, jamais révélé, payées en GOLD tout-ou-rien) : 1 Gambler « Lucky Hash » 6 GOLD (+5 GOLD si mise strictement au milieu) ; 2 Thief « Data Thief » 14 GOLD (vole 20 % de la somme des 2 autres mises) ; 4 Survivor « Failsafe » 5 GOLD (+20 % sur la mise si dernier). Payouts Gambler/Thief appliqués après pirates ET hackathon (`_payAugments`).
- **Course** : piste 1000 m ; `advanceTurns` = 1 tx qui joue 3 tours (events `TurnAdvanced`), puis lance la roulette. Fin quand 2 bateaux arrivés (`MAX_ARRIVALS = 2`), plusieurs arrivées au même tour → celui qui était devant avant le tour d'abord, puis le siège le plus bas.
- **Roulette** : `FHE.randEuint8()` on-chain → déchiffrement public → `finalizeRoulette` ; `% 3` : 0 = Cyber-Pirates, 1 = Ion Storm, 2 = Hackathon. `ROULETTE_WAIT = 18 s` (laisse le front rejouer les tours).
- **Pirates** : mises GOLD chiffrées (`placeBid`), la plus basse recule de 90 m (35 m si Armored). Égalités : le premier enchérisseur gagne. Mise non finançable → compte comme 0. Seul le perdant est révélé.
- **Hackathon** : mêmes mises ; plus haute +80 m, la mise du milieu **récupère le montant de la plus haute** (transfert chiffré), plus basse −20 m. Rangs révélés.
- **Tempête** : `stormChoose(id, pay)` : payer 15 GOLD pour rester ou reculer de 90 m ; timeout 45 s, `forceStorm` (absents reculent). Codes `10+seat` (payé) / `seat` (pas payé) pour avoir des handles distincts.
- **Timeouts** : `BID_TIMEOUT = 150 s` ; `closeBidding` / `forceReveal` / `forceStorm` appelables par n'importe qui après deadline (anti-blocage).
- **Stats permanentes** (publiques) : 1er +2 bonus (max 100), 2e rien, 3e −1 (min 0). `getStats` / `startGold`.

Phases (enum, indices utilisés en dur côté front) : 0 Joining, 1 BoatPicking, 2 BoatReveal, 3 Racing, 4 PirateBidding, 5 PirateReveal, 6 Finished, 7 Roulette, 8 StormChoice, 9 StormReveal, 10 HackBidding, 11 HackReveal.

## Zama FHEVM et GOLD (ERC-7984)

- Lib : `@fhevm/solidity` ^0.11 (`FHE`, `euint8/euint64/ebool`, `externalEuint*`), config réseau via héritage `ZamaEthereumConfig`.
- Modèle de révélation utilisé partout : `FHE.makePubliclyDecryptable(handle)` → le front (ou n'importe qui) appelle `publicDecrypt(handles)` (KMS) → tx `finalizeX(id, abiEncodedClearValues, decryptionProof)` → le contrat vérifie avec `FHE.checkSignatures`. **L'ordre des handles doit être identique** entre le front et le contrat, et deux valeurs chiffrées identiques partagent le même handle (d'où les offsets par siège).
- ACL : `FHE.allowThis` pour persister, `FHE.allowTransient(x, address(gold))` avant chaque appel au token.
- **GoldToken** : `ERC7984` d'OpenZeppelin (`@openzeppelin/confidential-contracts` ^0.5). `owner` + mapping `minters` ; `setMinter` (owner), `resetTo` et `mintTo` (minters uniquement — BoatRace est minter après déploiement). Soldes et transferts chiffrés.
- Paiements : `confidentialTransferFrom(joueur → BoatRace)` ; nécessite que le joueur ait fait `setOperator(BoatRace, until)` sur le token. En cas de solde insuffisant, l'ERC-7984 transfère 0 sans revert (le jeu s'appuie là-dessus).
- Déchiffrement privé (solde GOLD) : `fhe.ts::decryptMine` → keypair générée et gardée dans le worker, signature EIP-712 silencieuse du wallet de session sur la page (session 1 jour), `userDecrypt` sur le contrat TOKEN uniquement.
- **Performance** : le SDK Zama ne doit jamais tourner sur le fil principal (preuve ZK = plusieurs secondes de CPU, c'était la cause des gels). Les en-têtes COOP `same-origin` + COEP `credentialless` (`web/vercel.json`, `vite.config.ts`) rendent la page cross-origin isolated : le worker lance alors un pool de threads WASM ; sinon (Safari) il passe en mono-thread, toujours hors du fil principal.
- `SealedRanking.sol` : prototype isolé du classement de 3 mises scellées (même logique que `_computeRanks`), non utilisé par le front.

## Frontend : wallet et transactions

- Wallet : **wallet de session** (`sessionWallet.ts`), plus de MetaMask. Clé privée aléatoire créée dans le navigateur et stockée en `localStorage` (`cyboats_session_key_v1`, suffixe `_N` avec `?player=N` pour tester plusieurs sièges dans un même navigateur). `SessionWallet extends Wallet` sérialise les envois (Web Locks entre onglets) et suit le nonce localement (30 s) pour éviter les collisions avec les tx automatiques. Ne jamais afficher/logger/envoyer la clé.
- Gas : `useWallet` poll le solde ETH (15 s) ; sous `LOW_GAS_ETH = 0.003` il appelle `POST /api/fund {address}` (max 1×/min), attend la tx puis rafraîchit. `api/fund.ts` (Vercel, Web handler `POST(request)`) recharge jusqu'à `FUND_TARGET_ETH` (0.015) si solde < `FUND_MIN_ETH` (0.005) ; limites : 1 recharge/adresse/10 min, `FUND_IP_MAX`/IP/heure, `FUND_DAILY_MAX`/jour (Upstash Redis si configuré, sinon mémoire par instance), `ALLOWED_ORIGIN` optionnel, refuse les contrats. Clé `FUNDER_PRIVATE_KEY` uniquement en variable d'env Vercel (jamais `VITE_`, jamais commitée). `/api` n'est pas servi par `npm run dev` (utiliser `vercel dev` ou un déploiement preview).
- Les anciens comptes MetaMask gardent leurs stats/bonus ; les wallets de session repartent de zéro (le GOLD est de toute façon remis à 50 + bonus à chaque partie).
- Lectures : `chain.ts` (RPC public `ethereum-sepolia-rpc.publicnode.com`, `cacheTimeout: -1`). Écritures : contrats liés au signer.
- Approbation : `Lobby.ensureOperator()` appelle `setOperator(CONTRACT_ADDRESS, now + 60 jours)` avant create/join si `isOperator` est faux.
- Navigation : hash `#room=<id>` ; Lobby poll `roomCount`/`getRoom`, Room poll `getRoom` toutes les 3 s.
- Chaque tx : `await (await contract.fn(...)).wait()`, erreurs via `utils.errMsg`.
- **Automatisation coopérative** : les clients des joueurs déclenchent eux-mêmes les étapes publiques avec des délais décalés par siège (ex. `advanceTurns` auto après 20 s + 8 s × siège ; reveal roulette à `startAt + 8 s × siège` ; finalize enchères 8 s + 6 s × siège ; close après deadline). Le joueur dont la tx ferme une phase enchaîne directement le reveal. Un onglet fermé = d'autres prennent le relais.
- Augmentations achetées : mémorisées seulement en `localStorage` (`pb_augs_<contract>_<room>_<addr>`), le contrat ne les révèle jamais.
- Garde-fou : `App.tsx` compare `PLAYERS()` du contrat avec `boats.ts::PLAYERS` et affiche un bandeau si différent.

## Tests, déploiement, Sepolia

- Tests mock (`fhevm.isMock`) : `test/BoatRace.ts` (~23 cas : GOLD, boats, roulette, pirates, augmentations, hackathon, tempête, timeouts, stats, salles). Les tests Sepolia (`*Sepolia.ts`) sont skippés en mock et nécessitent un déploiement existant (`deployments.get`) + des comptes financés (le test envoie 0.005 ETH aux comptes 1 et 2).
- Vérification Etherscan : `npm run verify:sepolia` (tâche `tasks/verify.ts` → `verify-game`, lit `deployments/sepolia`, API Etherscan v2 avec une seule clé `ETHERSCAN_API_KEY`).
- Docs : `README.md` racine (pour les juges Zama), `hardhat/README.md`, `web/README.md`. Les contrats/tests d'exemple du template (Counter, FHECounter, SealedRanking) ont été supprimés.
- Déploiement : `hardhat-deploy` ; tag `BoatRace` (id `deploy_boatRace_v6_1`) déploie GoldToken puis BoatRace(gold) puis `setMinter(race, true)`. Le dossier `deployments/` est gitignoré. Changer `func.id` pour forcer un redéploiement.
- Config : Solidity 0.8.27, optimizer runs=1, evmVersion cancun, typechain → `types/` (ethers-v6). Réseaux : hardhat (31337), anvil (localhost:8545), sepolia (11155111, via Infura).
- Variables Hardhat (`npx hardhat vars`) : `MNEMONIC`, `INFURA_API_KEY`, `ETHERSCAN_API_KEY` (des valeurs de repli publiques/factices existent dans la config). Ne jamais lire, afficher ni committer leurs valeurs.
- Adresses Sepolia actuelles : dans `web/src/config.ts` (`CONTRACT_ADDRESS`, `TOKEN_ADDRESS`). Après redéploiement : mettre à jour ces deux adresses.

## Commandes utiles

```bash
# hardhat/
npm install
npx hardhat vars setup            # liste les variables à définir (MNEMONIC, INFURA_API_KEY, ETHERSCAN_API_KEY)
npm run compile                   # + typechain
npm test                          # tests mock FHEVM
npx hardhat test test/BoatRace.ts
npm run lint                      # solhint + eslint + prettier
npm run coverage
npx hardhat deploy --network sepolia --tags BoatRace
npm run test:sepolia              # lent (KMS), consomme de l'ETH Sepolia
npx hardhat verify --network sepolia <adresse> [args]

# web/
npm install
npm run dev                       # Vite
npm run build                     # tsc -b && vite build
npm run lint                      # oxlint
```

## Précautions importantes

- **Secrets** : ne jamais lire/afficher/committer mnémonique, clés privées, clés API (vars Hardhat, `*.env` gitignorés). Le mnémonique de repli « test test … junk » est le compte Hardhat public : ne jamais l'utiliser sur Sepolia avec des fonds réels.
- **Synchronisation contrat ↔ front (manuelle)** : toute modif de signature, d'event, du struct `Room` ou de l'enum `Phase` doit être répercutée dans `web/src/abi.ts` (ABI écrite à la main, l'event `PhaseChanged` y est en `uint8`), les indices de phase en dur (Game, BoatPicker, StormEvent, RoulettePanel…), `types.ts::PHASE_LABELS`, et les constantes miroir de `boats.ts`, `augments.ts`, `events.ts` (vitesses, coûts, dégâts, bits, ordre des events roulette). Les events `EventDrawn` et `HackathonResult` ne sont pas dans l'ABI front.
- Ordre des handles et unicité des valeurs chiffrées : respecter les offsets par siège (boats, stormCode) sinon le batch `publicDecrypt` casse.
- Redéployer change les adresses et remet à zéro salles, stats et soldes GOLD ; mettre à jour `config.ts`. Les joueurs devront refaire `setOperator` sur le nouveau token.
- `useReplay` lit les logs sur les 400 derniers blocs du RPC : sensible aux limites du RPC (repli : interpolation). Pendant le replay, la vue dérive arrivées/médailles des positions affichées ; garder `BOAT_MOVE_MS` aligné sur la transition CSS `.boat`.
- `@zama-fhe/relayer-sdk` est exclu de l'optimisation Vite (`optimizeDeps.exclude`) et nécessite `define: { global: "globalThis" }` : ne pas retirer.
- La CI (`hardhat/.github/workflows`) n'est pas à la racine du repo et ne tourne donc pas.
- Versions récentes dans web (TypeScript ~7, Vite 8) : vérifier la compatibilité avant de mettre à jour.
