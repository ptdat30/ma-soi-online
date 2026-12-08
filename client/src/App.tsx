import { useState } from 'react';
import { useSocket } from './hooks/useSocket';
import { HomeView } from './components/HomeView';
import { LobbyView } from './components/LobbyView';
import { GameView } from './components/GameView';
import { RoleGuideModal } from './components/RoleGuideModal';

export function App() {
  const {
    connected,
    gameState,
    playerId,
    lastError,
    createRoom,
    joinRoom,
    leaveRoom,
    updateSettings,
    applyPreset,
    setPlayMode,
    setGameVariant,
    reorderSeats,
    shuffleSeats,
    kickPlayer,
    addBots,
    removeAllBots,
    startGame,
    confirmRoleViewed,
    hostAdvancePhase,
    returnToLobby,
    submitCupid,
    submitBodyguard,
    submitWolf,
    submitWitch,
    submitSeer,
    finishSeerEarly,
    confirmOneNightWolf,
    submitOneNightWolfPeek,
    submitOneNightSeerCenter,
    skipNerfSeer,
    submitRobber,
    submitTroublemaker,
    submitWerewordsToken,
    submitWerewordsGuessed,
    submitWerewordsWolfGuess,
    submitSpellcaster,
    submitDrunkPick,
    submitHunterShot,
    voteSkipDiscussion,
    submitDayVote,
    submitTrialVote,
    sendChat,
  } = useSocket();

  const [guideOpen, setGuideOpen] = useState(false);

  return (
    <>
      {!gameState || !playerId ? (
        <HomeView
          connected={connected}
          lastError={lastError}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          onOpenGuide={() => setGuideOpen(true)}
        />
      ) : gameState.phase === 'LOBBY' ? (
        <LobbyView
          gameState={gameState}
          playerId={playerId}
          lastError={lastError}
          onUpdateSettings={updateSettings}
          onApplyPreset={applyPreset}
          onSetPlayMode={setPlayMode}
          onSetGameVariant={setGameVariant}
          onReorderSeats={reorderSeats}
          onShuffleSeats={shuffleSeats}
          onKickPlayer={kickPlayer}
          onAddBots={addBots}
          onRemoveAllBots={removeAllBots}
          onStartGame={startGame}
          onLeaveRoom={leaveRoom}
          onOpenGuide={() => setGuideOpen(true)}
        />
      ) : (
        <GameView
          gameState={gameState}
          playerId={playerId}
          lastError={lastError}
          onConfirmRoleViewed={confirmRoleViewed}
          onHostAdvancePhase={hostAdvancePhase}
          onReturnToLobby={returnToLobby}
          onSubmitCupid={submitCupid}
          onSubmitBodyguard={submitBodyguard}
          onSubmitWolf={submitWolf}
          onSubmitWitch={submitWitch}
          onSubmitSeer={submitSeer}
          onFinishSeerEarly={finishSeerEarly}
          onConfirmOneNightWolf={confirmOneNightWolf}
          onSubmitOneNightWolfPeek={submitOneNightWolfPeek}
          onSubmitOneNightSeerCenter={submitOneNightSeerCenter}
          onSkipNerfSeer={skipNerfSeer}
          onSubmitRobber={submitRobber}
          onSubmitTroublemaker={submitTroublemaker}
          onSubmitWerewordsToken={submitWerewordsToken}
          onSubmitWerewordsGuessed={submitWerewordsGuessed}
          onSubmitWerewordsWolfGuess={submitWerewordsWolfGuess}
          onSubmitSpellcaster={submitSpellcaster}
          onSubmitDrunkPick={submitDrunkPick}
          onSubmitHunterShot={submitHunterShot}
          onVoteSkipDiscussion={voteSkipDiscussion}
          onSubmitDayVote={submitDayVote}
          onSubmitTrialVote={submitTrialVote}
          onSendChat={sendChat}
          onOpenGuide={() => setGuideOpen(true)}
        />
      )}

      <RoleGuideModal isOpen={guideOpen} onClose={() => setGuideOpen(false)} />
    </>
  );
}

export default App;
