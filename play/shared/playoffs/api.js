import { createDiscoRpcClient } from '../disco-rpc.js?v=1';

export function createPlayoffApi(sport) {
  const {account, createGuest, rpc} = createDiscoRpcClient();
  return {
    account, createGuest,
    menu: () => rpc(sport.rpc + '_menu', {}),
    start: edition => rpc(sport.rpc + '_start', { p_edition: edition }),
    choose: (run, step, slot) => rpc(sport.rpc + '_choose', { p_run: run, p_step: step, p_slot: slot }),
    revise: (run, step, slot, expectedStep, expectedChoice) => rpc(sport.rpc + '_revise', {
      p_run: run, p_step: step, p_slot: slot, p_expected_step: expectedStep, p_expected_choice: expectedChoice
    })
  };
}
