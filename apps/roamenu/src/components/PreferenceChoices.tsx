import { preferenceCategories, type PreferenceCategory } from '@roamenu/contracts';
import { dietaryLabel } from '@roamenu/shared-utils/dietary-labels';
import { Text, TouchableOpacity, View } from 'react-native';
import { styles } from '../styles';

const categories = Object.keys(preferenceCategories) as PreferenceCategory[];

type Props = {
  language: string;
  selected: readonly PreferenceCategory[];
  onToggle: (category: PreferenceCategory) => void;
};

/** The fixed food preferences as chips to tap on and off. */
export function PreferenceChoices({ language, selected, onToggle }: Props) {
  return (
    <View style={styles.preferenceChoices}>
      {categories.map((category) => {
        const isSelected = selected.includes(category);
        return (
          <TouchableOpacity
            key={category}
            style={[styles.preferenceChoice, isSelected && styles.preferenceChoiceSelected]}
            onPress={() => onToggle(category)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
          >
            <Text style={[styles.preferenceChoiceText, isSelected && styles.preferenceChoiceTextSelected]}>
              {dietaryLabel(category, language)}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Adds `category` when it is missing and removes it when present. */
export function toggleCategory(
  categories: readonly PreferenceCategory[],
  category: PreferenceCategory,
): PreferenceCategory[] {
  return categories.includes(category) ? categories.filter((entry) => entry !== category) : [...categories, category];
}
