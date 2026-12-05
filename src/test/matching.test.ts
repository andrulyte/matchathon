import { describe, expect, it } from "vitest";
import { classifyRoles, formTeams, selectParticipants, teamCount } from "@/lib/matching";
import { DEFAULT_CONFIG, SAMPLE_PARTICIPANTS } from "@/lib/sample-data";

describe("team matching", () => {
  it("never accepts more people than the venue holds", () => {
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20);
    expect(r.accepted).toHaveLength(20);
    expect(r.waitlist).toHaveLength(SAMPLE_PARTICIPANTS.length - 20);
  });

  it("gives confirmed participants seats before unconfirmed ones", () => {
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20);
    expect(r.accepted.every((p) => p.confirmed)).toBe(true);
  });

  it("explains every waitlist decision and honours organiser overrides", () => {
    const last = SAMPLE_PARTICIPANTS.at(-1);
    if (!last) throw new Error("Missing fixture");
    const r = selectParticipants(SAMPLE_PARTICIPANTS, 20, { [last.id]: "accept" });
    expect(r.accepted.map((p) => p.id)).toContain(last.id);
    expect(r.waitlist.every((w) => w.reason.length > 0)).toBe(true);
  });

  it("keeps every team within min and max size and assigns each person once", () => {
    const { accepted } = selectParticipants(SAMPLE_PARTICIPANTS, 28);
    const { teams } = formTeams(accepted, DEFAULT_CONFIG);
    const ids = teams.flatMap((t) => t.members.map((m) => m.participant.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of teams) {
      expect(t.members.length).toBeGreaterThanOrEqual(4);
      expect(t.members.length).toBeLessThanOrEqual(5);
    }
  });

  it("reports when no team can be formed", () => {
    const r = formTeams(SAMPLE_PARTICIPANTS.slice(0, 3), DEFAULT_CONFIG);
    expect(r.teams).toHaveLength(0);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it("computes team counts within size bounds", () => {
    expect(teamCount(28, 4, 5)).toBe(6);
    expect(teamCount(3, 4, 5)).toBe(0);
  });

  it("gives people with several skills several roles", () => {
    const anna = SAMPLE_PARTICIPANTS[0];
    if (!anna) throw new Error("Missing fixture");
    expect(classifyRoles(anna)).toContain("Software Engineer");
    expect(classifyRoles({ ...anna, primarySkills: ["Python", "Figma"] })).toEqual(expect.arrayContaining(["Software Engineer", "UX/UI Designer"]));
  });
});

import { attendanceIssues, importAttendance, skillSimilarity, validateTeams } from '@/lib/matching';
import { buildDemo } from '@/lib/event-model';
const demo = buildDemo(Array.from({length:60},(_,i)=>({id:i+1,name:`Fictional ${i+1}`,skill:i%5===0?'Software Engineer':i%5===1?'AI / ML Engineer':i%5===2?'UX/UI Designer':i%5===3?'Product Manager':'Data Scientist',experience:i%3===0?'expert':i%3===1?'intermediate':'beginner'})));
it('demo has 60 registrations and accepts exactly 50 with ten waitlisted',()=>{const s=selectParticipants(demo.participants,50);expect(s.accepted).toHaveLength(50);expect(s.waitlist).toHaveLength(10);});
it('mandatory engineering is satisfied in every returned team of four to five',()=>{const p=selectParticipants(demo.participants,50).accepted;const r=formTeams(p,demo.config);expect(r.teams).toHaveLength(10);expect(validateTeams(r.teams,demo.config,p)).toEqual([]);expect(r.teams.every(t=>t.members.some(m=>classifyRoles(m.participant).includes('Software Engineer')))).toBe(true);});
it('impossible mandatory skills do not silently fall back',()=>{const c={...demo.config,challenges:[{name:'Impossible',maxTeams:20,requiredSkills:[{skill:'Quantum physicist',count:1}]}]};const r=formTeams(demo.participants.slice(0,50),c);expect(r.teams).toHaveLength(0);expect(r.warnings.join()).toContain('Quantum physicist');});
it('attendance imports match normalised email, never names, and are idempotent',()=>{const p=demo.participants[0];if(!p)throw new Error('Missing fixture');const csv=`email,status\n ${p.email.toUpperCase()} ,checked-in`;const once=importAttendance(csv,demo.participants);const twice=importAttendance(csv,once.participants);expect(once.matched).toBe(1);expect(twice.participants).toEqual(once.participants);expect(importAttendance(`name,status\n${p.name},checked-in`,demo.participants).matched).toBe(0);});
it('skill similarity is normalised Jaccard overlap',()=>{const p=demo.participants[0];if(!p)throw new Error('Missing fixture');expect(skillSimilarity(p,p)).toBe(1);expect(skillSimilarity({...p,skillRoles:[],primarySkills:[],secondarySkills:[]},{...p,skillRoles:[],primarySkills:[],secondarySkills:[]})).toBe(0);});
it('reshuffling uses checked-in participants only and preserves locked teams',()=>{const p=demo.participants.slice(0,20).map(p=>({...p,attendance:'checked-in' as const}));const c={...demo.config,capacity:50};const before=formTeams(p,c).teams;const first=before[0];if(!first)throw new Error('No team');first.locked=true;const after=formTeams(p,c,before);expect(after.teams.find(t=>t.id===first.id)?.members.map(m=>m.participant.id).sort()).toEqual(first.members.map(m=>m.participant.id).sort());expect(after.teams.flatMap(t=>t.members).every(m=>m.participant.attendance==='checked-in')).toBe(true);});
it('live attendance reports a team missing an essential engineer',()=>{const p=demo.participants.slice(0,10);const ts=formTeams(p,demo.config).teams;expect(ts.length).toBeGreaterThan(0);expect(attendanceIssues(ts,demo.config,p).join()).toContain('Software Engineer');});
