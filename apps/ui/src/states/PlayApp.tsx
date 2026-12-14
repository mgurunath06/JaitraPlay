import { answer as recordAnswer } from "./learning";
import { binaryChoices } from "./garden";
import { edge, quizGesture } from "./motion";
import { GameCamera, Thumbs } from "./GameCamera";
import { completeRound } from "./island";
import { RoomGame } from "./RoomGame";
import { clearMimoAnswer, reactMimo, showMimoAnswer, speakMimo } from "../components/mimo";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { GeneratedQuestion, QuestionRequest } from "../../../../packages/contracts/src";
import { VoiceAnswer } from "../voice/VoiceAnswer";
import { coreClient } from "../app/coreClient";
import { chooseTopic, readRiddleMix, type TopicMix } from "./riddleMix";

export interface PlayableActivity {
  activityId: string;
  requiresRoomMode?: boolean;
  title: string;
  description: string;
  icon: string;
}

function numbered(id: string, count: number) {
  return ["picture_guess", "riddle_guess"].includes(id) && count >= 2 && count <= 5;
}

const PROVIDER_LABELS: Record<GeneratedQuestion["provider"], string> = {
  mwapi: "MWAPI",
  startupapi: "STARTUPAPI",
  openrouter: "OPENROUTER",
  local: "LOCAL",
};

export function PlayApp({ activity, onBack, voiceAvailable = false, questionLoader = coreClient.getQuestion, questionSpeech }: { activity: PlayableActivity; onBack: () => void; voiceAvailable?: boolean; questionLoader?: (activityId: string, request: QuestionRequest) => Promise<GeneratedQuestion>; questionSpeech?: (question: GeneratedQuestion) => string }) {
  const isRiddle = activity.activityId === "riddle_guess";
  const mixRef = useRef(readRiddleMix());
  const topicCounts = useRef<TopicMix>({ objects: 0, riddles: 0, colours: 0, geography: 0, patterns: 0 });
  const [question, setQuestion] = useState<GeneratedQuestion | null>(null);
  const recentPrompts = useRef<string[]>([]);
  const requestSequence = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [round, setRound] = useState(1);
  const [stars, setStars] = useState(0);
  const [hintUsed, setHintUsed] = useState(false);

  const loadQuestion = useCallback(async (previousPrompt: string | null, neededHint: boolean) => {
    const sequence = ++requestSequence.current;
    const topic = isRiddle ? chooseTopic(mixRef.current, topicCounts.current) : undefined;
    setLoading(true);
    setError(false);
    try {
      const next = await questionLoader(activity.activityId, {
        previousPrompt,
        neededHint,
        recentPrompts: recentPrompts.current,
        ...(topic ? { topic } : {}),
      });
      if (sequence !== requestSequence.current) return;
      setQuestion(next);
      if (binaryChoices(next.choices) && !numbered(activity.activityId,next.choices.length)) {
        speakMimo((questionSpeech?.(next) ?? next.prompt) + " Thumbs up for yes, thumbs down for no!");
      } else {
        const hint = numbered(activity.activityId,next.choices.length)
          ? binaryChoices(next.choices)
            ? " Show fingers for the number, or thumbs up for yes, down for no!"
            : " Show fingers for the number. Thumbs up for one, down for two!"
          : "";
        speakMimo((questionSpeech?.(next) ?? next.prompt) + hint);
      }
      if (topic) topicCounts.current[topic] += 1;
      recentPrompts.current = [...recentPrompts.current, next.prompt].slice(-10);
      setHintUsed(false);
    } catch {
      if (sequence === requestSequence.current) setError(true);
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [activity.activityId, isRiddle, questionLoader, questionSpeech]);

  useEffect(() => {
    // Defer one tick so StrictMode's discarded effect does not generate a paid round.
    const timer = window.setTimeout(() => void loadQuestion(null, false), 0);
    return () => { window.clearTimeout(timer); requestSequence.current += 1; };
  }, [loadQuestion]);

  const next = () => {
    reactMimo("start");
    clearMimoAnswer();
    const previous = question?.prompt ?? null;
    setQuestion(null);
    setRound((value) => value + 1);
    void loadQuestion(previous, hintUsed);
  };

  return (
    <GameShell
      activity={activity}
      round={round}
      stars={stars}
      provider={question?.provider ?? null}
      questionFailed={error}
      onBack={onBack}
    >
      {loading && <LoadingRound />}
      {error && (
        <div className="question-error" role="alert">
          <span aria-hidden="true">🌧️</span>
          <h2>Mimo needs a tiny moment</h2>
          <p>The game could not load a question.</p>
          <button className="next-button" type="button" onClick={() => void loadQuestion(question?.prompt ?? null, hintUsed)}>Try again</button>
        </div>
      )}
      {!loading && !error && question && (
        question.kind === "room_hunt" ? (
          <RoomGame onBack={onBack}><RoomHunt question={question} onNext={next} /></RoomGame>
        ) : (
          <QuizRound voiceAvailable={voiceAvailable} activityId={activity.activityId} question={question} questionSpeech={questionSpeech} hintUsed={hintUsed} onHint={() => { reactMimo("hint"); setHintUsed(true); }} onCorrect={() => setStars((value) => value + 1)} onNext={next} />
        )
      )}
    </GameShell>
  );
}

function QuizRound({ activityId, question, hintUsed, onHint, onCorrect, onNext, voiceAvailable, questionSpeech }: { voiceAvailable: boolean; activityId: string; question: GeneratedQuestion; hintUsed: boolean; onHint: () => void; onCorrect: () => void; onNext: () => void; questionSpeech?: (question: GeneratedQuestion) => string }) {
  const [choice, setChoice] = useState<string | null>(null);
  const correct = choice === question.answer;
  const choose = (value: string) => {
    if (choice !== null) return;
    setChoice(value);
    if (question.visit) recordAnswer({token:question.visit,game:activityId,signature:""},value===question.answer);
    completeRound();
    showMimoAnswer(question);
    reactMimo(value === question.answer ? "correct" : "encourage");
    if (value === question.answer) onCorrect();
  };
  const binary = binaryChoices(question.choices);
  const [gesture] = useState(edge);
  const hands = numbered(activityId,question.choices.length);
  const colourGame = activityId === "colours_shapes";

  return (
    <>
      <h2 className="game-question">{question.prompt}</h2>
      {hands && choice === null && <GameCamera game={activityId} observe={(s,t) => {
        const n = gesture(quizGesture(s,question.choices.length, binary?.yes === question.choices[1].value),t);
        if (n) choose(question.choices[n-1].value);
      }} />}
      {binary && !hands && choice === null && <Thumbs game={activityId} answer={yes=>choose(yes ? binary.yes : binary.no)} />}
      {questionSpeech && <div className="hint-row"><button className="hint-button" type="button" onClick={() => speakMimo(questionSpeech(question))}>🔊 Hear Mimo again</button></div>}
      <div className="hint-row">
        {!hintUsed ? <button className="hint-button" type="button" onClick={onHint}>💡 Show a hint</button> : <p className="game-clue">💡 {question.hint}</p>}
      </div>
      <div className={`choice-grid ${colourGame ? "colour-grid" : ""} ${activityId === "picture_guess" ? "picture-grid" : ""}`}>
        {question.choices.map((item, index) => {
          const selected = choice === item.value;
          const answer = choice !== null && item.value === question.answer;
          return (
            <button key={item.value} type="button" className={`choice-button ${selected ? "selected" : ""} ${answer ? "correct" : ""}`} disabled={choice !== null} onClick={() => choose(item.value)} aria-label={`Option ${index + 1}: ${item.label}`}>
              <span className="choice-number" aria-hidden="true">{index + 1}</span>
              {hands && index < 2 && <span aria-hidden="true">{(binary ? item.value===binary.yes : index===0) ? "👍" : "👎"}</span>}
              {["big","small"].includes(item.value) && /^[●■▲]/u.test(item.label)
                ? <span style={{fontSize:item.value==="big" ? "5rem" : "2rem", color:item.label.split(" ")[1]}}>{item.label[0]}</span>
                : item.color ? <span className="colour-swatch" style={/[●■▲★]/u.test(item.label) ? { color: item.color, backgroundColor: "transparent", fontSize: "5rem" } : { backgroundColor: item.color }} aria-hidden="true">{/[●■▲★]/u.test(item.label) ? item.label : ""}</span> : <span className={`choice-label ${/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\s]+$/u.test(item.label) ? "is-picture" : ""}`}>{item.label}</span>}
              {!colourGame && <span className="sr-only">{item.value}</span>}
            </button>
          );
        })}
      </div>
      {choice === null && voiceAvailable && <VoiceAnswer choices={question.choices} numberChoices onAnswer={choose} />}
      {choice !== null && (
        <div className={`game-feedback ${correct ? "success" : "try-again"}`} role="status">
          <span><strong>{correct ? "Brilliant! ⭐" : "Good try!"}</strong> {question.explanation}</span>
          <button type="button" className="next-button" onClick={onNext}>Next question →</button>
        </div>
      )}
    </>
  );
}

function RoomHunt({ question, onNext }: { question: GeneratedQuestion; onNext: () => void }) {
  const [found, setFound] = useState(false);
  return <div className="room-hunt">
    <p className="eyebrow">Look around you</p>
    <h2 className="game-question">{question.prompt}</h2>
    <p>{question.hint}</p>
    {!found ? <>
      <button className="primary" onClick={() => { if (question.visit) recordAnswer({token:question.visit,game:question.activityId,signature:""},true); showMimoAnswer(question); reactMimo("correct"); setFound(true); completeRound(); }}>I found one!</button>
      <button className="back-button" onClick={onNext}>Skip this hunt</button>
    </> : <div className="game-feedback success" role="status">
      <span>{question.explanation}</span>
      <button className="next-button" onClick={onNext}>Next adventure →</button>
    </div>}
  </div>;
}

function GameShell({ activity, round, stars, provider, questionFailed, onBack, children }: { activity: PlayableActivity; round: number; stars: number; provider: GeneratedQuestion["provider"] | null; questionFailed: boolean; onBack: () => void; children: ReactNode }) {
  const providerLabel = questionFailed ? "QUESTION FAILED" : provider === null ? "LOADING" : PROVIDER_LABELS[provider];
  return (
    <section className="panel game-panel" aria-labelledby="game-title">
      <div className="game-toolbar">
        <button className="back-button game-back" type="button" onClick={onBack}><span aria-hidden="true">←</span> Exit to home</button>
        <span className="game-name" id="game-title"><span aria-hidden="true">{activity.icon}</span> {activity.title}</span>
        <span className="game-status">
          <span className="provider-indicator" aria-label={`Question API: ${providerLabel}`}>API · {providerLabel}</span>
          <span className="score" aria-label={`${stars} stars`}>⭐ {stars}</span>
        </span>
      </div>
      <div className="endless-progress">Question {round} · Keep playing as long as you like</div>
      {children}
    </section>
  );
}

function LoadingRound() {
  return <div className="loading-round" role="status"><span aria-hidden="true">✨</span><h2>Mimo is making a new question…</h2></div>;
}
