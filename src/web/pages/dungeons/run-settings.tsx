import { ChoiceSetting } from '../../components/settings-menu/choice-setting.tsx';
import { NumberSetting } from '../../components/settings-menu/number-setting.tsx';
import { SettingsMenu } from '../../components/settings-menu/settings-menu.tsx';
import type { DungeonGathering } from '../../providers/saved-settings.ts';
import { useSettings } from '../../providers/settings.tsx';

const RUN_CHOICES = [{ value: 'boss', label: 'Boss Run' }, { value: 'full', label: 'Full Clear' }] as const;
const CHEST_CHOICES = [{ value: 'open', label: 'Loot them' }, { value: 'skip', label: 'Skip' }] as const;
const GATHERING_CHOICES: readonly { readonly value: DungeonGathering; readonly label: string }[] = [
  { value: '', label: 'Skip nodes' },
  { value: 'h', label: 'Herbs' },
  { value: 'o', label: 'Ore' },
  { value: 'ho', label: 'Herbs & Ore' },
];
const REAL_CHOICES = [{ value: 'skip', label: 'Leave out' }, { value: 'count', label: 'Include (once a day)' }] as const;

/** What a run stops for besides the mobs. */
const StopSettings = () => {
  const { settings, changeSettings } = useSettings();
  return (
    <>
      <ChoiceSetting
        isWide
        label="Chests & Ground Loot"
        title="Chests, crates and loot lying on the ground: opened, a few seconds each, or left."
        choices={CHEST_CHOICES}
        value={settings.opensChests ? 'open' : 'skip'}
        onChange={(choice) => changeSettings({ opensChests: choice === 'open' })}
      />
      <ChoiceSetting
        isWide
        label="Gathering"
        title="Herb and ore nodes inside: gathered (by someone in the group with the skill), or left."
        choices={GATHERING_CHOICES}
        value={settings.dungeonGathering}
        onChange={(dungeonGathering) => changeSettings({ dungeonGathering })}
      />
      <ChoiceSetting
        isWide
        label="Undermine Reals"
        title="Many bosses give each player a Tarnished Undermine Real, once a day each. Five buy a Damaged Undermine Supply Crate in Booty Bay: a Real counts for a fifth of what a crate holds at today's prices."
        choices={REAL_CHOICES}
        value={settings.countsReals ? 'count' : 'skip'}
        onChange={(choice) => changeSettings({ countsReals: choice === 'count' })}
      />
    </>
  );
};

/** What a run does, and who does it. */
const RunSettings = () => {
  const { settings, changeSettings } = useSettings();
  return (
    <SettingsMenu isWide>
      <ChoiceSetting
        isWide
        label="Run"
        title="A boss run: the quickest way through the bosses, killing only the packs in the way. A full clear: every mob."
        choices={RUN_CHOICES}
        value={settings.dungeonRun}
        onChange={(dungeonRun) => changeSettings({ dungeonRun })}
      />
      <NumberSetting
        label="Minimum Drop Percent"
        title="Only count drops at least this likely. The same setting as Grinding's."
        value={settings.minimumChance}
        least={0}
        most={100}
        whenEmpty={{ value: 0, placeholder: 'Any' }}
        onChange={(minimumChance) => changeSettings({ minimumChance })}
      />
      <NumberSetting
        label="Group DPS"
        title="The group's damage per second together: each kill takes the mob's health ÷ this. 1,200 is about three damage dealers at 350 and a tank."
        value={settings.groupDamage}
        least={1}
        most={1_000_000}
        onChange={(groupDamage) => changeSettings({ groupDamage })}
      />
      <StopSettings />
    </SettingsMenu>
  );
};

export { RunSettings };
