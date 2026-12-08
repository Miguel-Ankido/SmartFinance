import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getPlanBadgeColors, type PlanTier } from '../lib/plans';

interface PlanBadgeProps {
  plan: PlanTier;
  size?: 'sm' | 'md';
  onPress?: () => void;
  showIcon?: boolean;
}

export const PlanBadge: React.FC<PlanBadgeProps> = ({
  plan,
  size = 'sm',
  onPress,
  showIcon = true,
}) => {
  const palette = getPlanBadgeColors(plan);
  const prefix = showIcon ? (plan === 'ultra' ? '👑 ' : plan === 'pro' ? '★ ' : '') : '';

  const content = (
    <View
      style={[
        styles.badge,
        size === 'md' ? styles.badgeMd : styles.badgeSm,
        {
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
        },
      ]}>
      <Text
        style={[
          styles.badgeText,
          size === 'md' ? styles.badgeTextMd : styles.badgeTextSm,
          { color: palette.textColor },
        ]}>
        {prefix}
        {palette.label}
      </Text>
    </View>
  );

  if (!onPress) {
    return content;
  }

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Plano atual ${palette.label}. Toque para ver planos.`}>
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeSm: {
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeMd: {
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  badgeText: {
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  badgeTextSm: {
    fontSize: 10,
  },
  badgeTextMd: {
    fontSize: 11,
  },
});
