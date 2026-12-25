import type { GatheringGloves } from '../../../domain/loop.ts';
import type { Profession } from '../../../schema/gathering.ts';
import type { Choice } from '../../components/dropdown/dropdown.tsx';
import { ChoiceSetting } from '../../components/settings-menu/choice-setting.tsx';
import { NumberSetting } from '../../components/settings-menu/number-setting.tsx';
import { SettingsMenu } from '../../components/settings-menu/settings-menu.tsx';
import { WORDS } from '../../gathering/words.ts';
import { useGathering } from '../../providers/gathering.tsx';
import { HARVEST_RANKS, MOST_SKILL } from '../../providers/saved-gathering.ts';
import { useSettings } from '../../providers/settings.tsx';
import { LAYER_CHOICES, TRAVEL_CHOICES } from '../choices.ts';

/** Props of {@link GatherSettings} and its parts. */
interface GatherSettingsProps {
  readonly profession: Profession;
}

const FALL_CHOICES = ['None', 'Half Health', '90% of Health'].map((label, value) => ({ value, label }));
const GLOVE_CHOICES: readonly Choice<GatheringGloves>[] = [{ value: 'none', label: 'None' }, { value: 'skill2', label: '+2 Skill' }, { value: 'skill5', label: '+5 Skill' }];
/** Lotus Claw is for herbs only. */
const HERB_GLOVE_CHOICES: readonly Choice<GatheringGloves>[] = [...GLOVE_CHOICES, { value: 'lotus', label: 'Lotus Claw' }];
const HARVEST_CHOICES = HARVEST_RANKS.map((value) => ({ value, label: value === 0 ? 'None' : `Rank ${value}` }));

/** The character's skill, and how it gets around. */
const RideSettings = ({ profession }: GatherSettingsProps) => {
  const { choices: { [profession]: choice }, changeChoice } = useGathering();
  return (
    <>
      <NumberSetting
        label={WORDS[profession].skill}
        title="Your skill: loops only count nodes you can gather."
        value={choice.skill}
        least={1}
        most={MOST_SKILL}
        onChange={(skill) => changeChoice(profession, { skill })}
      />
      <ChoiceSetting
        label="Travel"
        title="How you get around between herbs."
        choices={TRAVEL_CHOICES}
        value={choice.speed}
        isWide
        onChange={(speed) => changeChoice(profession, { speed })}
      />
      <ChoiceSetting
        label="Max Fall Damage"
        title="The most of your health a fall may cost: routes drop off ledges up to this height."
        choices={FALL_CHOICES}
        value={choice.fall}
        isWide
        onChange={(fall) => changeChoice(profession, { fall })}
      />
    </>
  );
};

/** What makes the character find more. */
const BonusSettings = ({ profession }: GatherSettingsProps) => {
  const { choices: { [profession]: choice }, changeChoice } = useGathering();
  return (
    <>
      <ChoiceSetting
        label="Glove Enchant"
        title="One enchant fits on gloves: more skill, or (herbs) Lotus Claw's chance of Death Lotus from any herb in Mount Hyjal."
        choices={profession === 'herbalism' ? HERB_GLOVE_CHOICES : GLOVE_CHOICES}
        value={choice.gloves}
        isWide
        onChange={(gloves) => changeChoice(profession, { gloves })}
      />
      <ChoiceSetting
        label="Bountiful Harvest"
        title="The Legacy perk: 20% more likely a rank to find Scarce materials (such as Stranglevine) when gathering."
        choices={HARVEST_CHOICES}
        value={choice.bountifulHarvest}
        isWide
        onChange={(bountifulHarvest) => changeChoice(profession, { bountifulHarvest })}
      />
    </>
  );
};

/** How the player gathers. Grinding has the last two settings as well. */
const GatherSettings = ({ profession }: GatherSettingsProps) => {
  const { settings, changeSettings } = useSettings();
  return (
    <SettingsMenu isWide>
      <RideSettings profession={profession} />
      <BonusSettings profession={profession} />
      <NumberSetting
        label="Character DPS"
        title="Your damage per second on one target, for the mobs near the spots that attack while you gather (the route rides around camps where that's quicker). The same setting as Grinding's. About 350 is the median class at level 60."
        value={settings.damagePerSecond}
        least={1}
        most={100_000}
        onChange={(damagePerSecond) => changeSettings({ damagePerSecond })}
      />
      <ChoiceSetting
        label="Layer Swaps"
        title="Layer swaps an hour. Every layer has its own nodes, so a lap after a swap finds every spot up, not only the ones back since your last lap. The same setting as Grinding's."
        choices={LAYER_CHOICES}
        value={settings.layerSwaps}
        isWide
        onChange={(layerSwaps) => changeSettings({ layerSwaps })}
      />
    </SettingsMenu>
  );
};

export { GatherSettings };
