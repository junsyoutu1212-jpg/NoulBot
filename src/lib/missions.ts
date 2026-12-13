/**
 * 오늘의 미션
 *
 * 하루 단위 활동 기록(store 의 DailyStats)을 기준으로 달성 여부를 판단합니다.
 * 판단과 보상은 분리되어 있어, 명령어는 `missionProgress` 로 상태만 보여 주고
 * 보상을 받을 때만 store.claimMissionReward 를 호출합니다.
 */

export type MissionMetric = 'checkIn' | 'messages' | 'games';

export interface Mission {
  id: string;
  label: string;
  description: string;
  metric: MissionMetric;
  target: number;
  reward: number;
}

export const DAILY_MISSIONS: readonly Mission[] = [
  {
    id: 'attendance',
    label: '출석 체크',
    description: '`/출석체크` 로 오늘 출석하기',
    metric: 'checkIn',
    target: 1,
    reward: 100,
  },
  {
    id: 'chat',
    label: '대화 5회',
    description: '오늘 채팅 5번 보내기',
    metric: 'messages',
    target: 5,
    reward: 120,
  },
  {
    id: 'game',
    label: '미니게임 3회',
    description: '오늘 미니게임 3번 즐기기',
    metric: 'games',
    target: 3,
    reward: 150,
  },
];

export interface MissionCounters {
  checkIn: boolean;
  messages: number;
  games: number;
}

/** 지금까지의 진행량 (0 ~ target) */
export function missionProgress(mission: Mission, counters: MissionCounters): number {
  const raw =
    mission.metric === 'checkIn'
      ? counters.checkIn
        ? 1
        : 0
      : mission.metric === 'messages'
        ? counters.messages
        : counters.games;

  const value = Number.isFinite(raw) ? Math.floor(raw) : 0;
  return Math.max(0, Math.min(mission.target, value));
}

export function isMissionComplete(mission: Mission, counters: MissionCounters): boolean {
  return missionProgress(mission, counters) >= mission.target;
}

export function findMission(id: string): Mission | null {
  const key = String(id ?? '').trim();
  return DAILY_MISSIONS.find((mission) => mission.id === key) ?? null;
}
