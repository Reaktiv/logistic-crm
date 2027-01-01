// tasks/setup.js — registers the command menu. Run after changing COMMANDS:
//   npx tgcloud run tasks/setup
import { api } from 'sdk';
import { COMMANDS } from '../lib/texts.js';

export default async function () {
  await api.setMyCommands({ commands: COMMANDS });
}
