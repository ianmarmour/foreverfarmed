import { LAYER_SWAP_CHOICES } from '../../../domain/farm.ts';
import { ChoiceSetting } from '../../components/settings-menu/choice-setting.tsx';
import { NumberSetting } from '../../components/settings-menu/number-setting.tsx';
import { SettingsMenu } from '../../components/settings-menu/settings-menu.tsx';
import { useSettings } from '../../providers/settings.tsx';

const TRAVEL_CHOICES = [
  { value: 7, label: 'Walking' },
  { value: 9.8, label: 'Travel Form (+40%)' },
  { value: 11.2, label: 'Mount (+60%)' },
  { value: 14, label: 'Epic Mount (+100%)' },
];
const LAYER_CHOICES = LAYER_SWAP_CHOICES.map((value) => ({ value, label: value === 0 ? 'Off' : String(value) }));

/** What the gold of a mob depends on besides its loot. */
const FarmSettings = () => {
  const { settings, changeSettings } = useSettings();
  return (
    <SettingsMenu>
      <NumberSetting
        label="Minimum Drop Percent"
        title="Only count drops at least this likely, e.g. 1 ignores 1-in-200 world drops. Empty or 0 counts every drop."
        value={settings.minimumChance}
        least={0}
        most={100}
        whenEmpty={{ value: 0, placeholder: 'Any' }}
        onChange={(minimumChance) => changeSettings({ minimumChance })}
      />
      <NumberSetting
        label="Character DPS"
        title="Your damage per second on one target. Each kill takes the mob's health ÷ DPS, plus the run to its next spawn and looting. About 350 is the median class at level 60."
        value={settings.damagePerSecond}
        least={1}
        most={100_000}
        onChange={(damagePerSecond) => changeSettings({ damagePerSecond })}
      />
      <NumberSetting
        label="Character Health"
        title="How much damage your character can take in one pull before going down (health, with armor and self-healing taken into account). A spawn point whose pull would do more before you've killed it all is skipped for the mob's safer ones."
        value={settings.health}
        least={1}
        most={1_000_000}
        onChange={(health) => changeSettings({ health })}
      />
      <ChoiceSetting
        label="Travel"
        title="How you get to the next spawn point: on foot, or mounting up (3 s, travel form 1.5 s) when it's far enough away for that to be quicker."
        choices={TRAVEL_CHOICES}
        value={settings.travelSpeed}
        isWide
        onChange={(travelSpeed) => changeSettings({ travelSpeed })}
      />
      <ChoiceSetting
        label="Layer Swaps"
        title="Layer swaps an hour. Every layer has its own spawns, so each swap finds a fresh set of the mob in the open world."
        choices={LAYER_CHOICES}
        value={settings.layerSwaps}
        onChange={(layerSwaps) => changeSettings({ layerSwaps })}
      />
    </SettingsMenu>
  );
};

export { FarmSettings };
