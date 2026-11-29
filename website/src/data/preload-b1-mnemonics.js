import editoB1Mnemonics from './mnemonics/edito-b1.json' with {type: 'json'};
import {registerMnemonicShard} from './mnemonics-runtime.js';

registerMnemonicShard('edito-b1', editoB1Mnemonics);
