import { subscriptionPlans, type SubscriptionPlanId } from '@roamenu/contracts';
import { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import type { RestaurantDetails } from '../api';
import { api, mockAuthEnabled, publicSiteUrl } from '../config';
import {
  buyPlan,
  loadStorePlans,
  manageSubscription,
  restorePurchases,
  storeAvailable,
  type StorePlan,
} from '../purchases';
import { errorMessage, format, text } from '../text';
import { Button, Card, Loading, Message, Screen, styles } from '../ui';

const planOrder: SubscriptionPlanId[] = ['languages_10', 'languages_20', 'languages_all'];
const planName = (plan: SubscriptionPlanId) => text[`plan_${plan}`];

type Props = { details: RestaurantDetails; userId: string; onChanged: () => void; onBack: () => void };

/** The plans, bought through the App Store or Google Play (RevenueCat), and the store's own management screen. */
export function SubscriptionScreen({ details, userId, onChanged, onBack }: Props) {
  const { access } = details;
  const [plans, setPlans] = useState<StorePlan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!storeAvailable) return;
    let active = true;
    loadStorePlans(userId)
      .then((loaded) => active && setPlans(loaded))
      .catch((loadError: unknown) => active && setError(format(text.purchaseFailed, { reason: String(loadError) })));
    return () => {
      active = false;
    };
  }, [userId]);

  /** Runs a store action, then has the server read the result from the store. */
  const withStore = async (action: () => Promise<boolean | void>) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if ((await action()) === false) return;
      const refreshed = await api.refreshSubscription();
      if (!refreshed.ok) {
        setError(errorMessage(refreshed));
        return;
      }
      if (refreshed.access.status === 'active') setNotice(text.purchaseDone);
      onChanged();
    } catch (storeError) {
      setError(
        format(text.purchaseFailed, { reason: storeError instanceof Error ? storeError.message : String(storeError) }),
      );
    } finally {
      setBusy(false);
    }
  };

  const mock = async (plan: SubscriptionPlanId | null) => {
    const result = await api.mockSubscription(plan);
    if (result.ok) onChanged();
    else setError(errorMessage(result));
  };

  const activePlan = access.status === 'active' ? access.plan : null;

  return (
    <Screen title={text.subscription} onBack={onBack}>
      <Text style={styles.muted}>{text.planIncludes}</Text>
      {!storeAvailable ? <Message kind="warning">{text.storeUnavailable}</Message> : null}
      {storeAvailable && plans === null && !error ? <Loading /> : null}
      {plans && plans.length === 0 ? <Message kind="warning">{text.noPlansForSale}</Message> : null}

      {planOrder.map((plan) => {
        const storePlan = plans?.find((candidate) => candidate.plan === plan);
        const current = activePlan === plan;
        return (
          <Card key={plan}>
            <Text style={styles.subtitle}>{planName(plan)}</Text>
            <Text style={styles.body}>
              {storePlan
                ? format(text.perMonth, { price: storePlan.price })
                : format(text.perMonth, { price: `US$${subscriptionPlans[plan].priceUsd}` })}
            </Text>
            {current ? (
              <Text style={styles.muted}>{text.currentPlan}</Text>
            ) : storePlan ? (
              <Button
                label={text.choosePlan}
                busy={busy}
                onPress={() => void withStore(() => buyPlan(userId, storePlan))}
              />
            ) : null}
          </Card>
        );
      })}

      <Message kind="error">{error}</Message>
      <Message>{notice}</Message>

      {storeAvailable ? (
        <View style={styles.buttons}>
          <Button
            kind="secondary"
            label={text.restorePurchases}
            busy={busy}
            onPress={() => void withStore(() => restorePurchases(userId))}
          />
          {activePlan ? (
            <Button kind="secondary" label={text.manageSubscription} onPress={() => void manageSubscription(userId)} />
          ) : null}
        </View>
      ) : null}

      <Text style={styles.muted}>{text.autoRenewNote}</Text>
      <View style={{ flexDirection: 'row', gap: 16 }}>
        <Button kind="link" label={text.terms} onPress={() => void Linking.openURL(`${publicSiteUrl}/terms`)} />
        <Button kind="link" label={text.privacy} onPress={() => void Linking.openURL(`${publicSiteUrl}/privacy`)} />
      </View>

      {mockAuthEnabled ? (
        <Card>
          <Text style={styles.label}>{text.mockPlans}</Text>
          {planOrder.map((plan) => (
            <Button key={plan} kind="secondary" label={planName(plan)} onPress={() => void mock(plan)} />
          ))}
          <Button kind="link" label={text.endMockPlan} onPress={() => void mock(null)} />
        </Card>
      ) : null}
    </Screen>
  );
}
