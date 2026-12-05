import { StatusBar } from 'expo-status-bar';
import type { SharedLanguage } from '@roamenu/shared-utils/translations';
import { Fragment, useCallback, useEffect, useEffectEvent, useState } from 'react';
import { Alert, BackHandler, SafeAreaView, Text } from 'react-native';
import type { ApiFailure, RestaurantDetails } from './src/api';
import { api, apiUrl } from './src/config';
import { AccountScreen } from './src/screens/AccountScreen';
import { CreateRestaurantScreen } from './src/screens/CreateRestaurantScreen';
import { LanguagesScreen } from './src/screens/LanguagesScreen';
import { MenuEditorScreen } from './src/screens/MenuEditorScreen';
import { defaultMenuName, type Restaurant } from '@roamenu/contracts';
import { QrScreen } from './src/screens/QrScreen';
import { RestaurantScreen } from './src/screens/RestaurantScreen';
import { SignInScreen } from './src/screens/SignInScreen';
import { SubscriptionScreen } from './src/screens/SubscriptionScreen';
import { useSession, type Session } from './src/session';
import { applyLayoutDirection, getDeviceLanguage, loadSavedLanguage, saveLanguage } from './src/language';
import { errorMessage, setTextLanguage, text } from './src/text';
import { Button, Loading, Message, Screen, styles } from './src/ui';

// Roamenu Biz: restaurant owners scan and correct their menus, which guests read on the Roamenu website
// in their own language. See docs/restaurants.md.

type Route =
  | { name: 'menu'; menuId: string }
  | { name: 'languages' }
  | { name: 'qr' }
  | { name: 'account' }
  | { name: 'subscription' };

/** The interface language: the saved choice, otherwise the phone's. Changing it re-renders every screen. */
function useAppLanguage() {
  const [language, setLanguage] = useState<SharedLanguage>(() => {
    const deviceLanguage = getDeviceLanguage();
    setTextLanguage(deviceLanguage);
    return deviceLanguage;
  });

  useEffect(() => {
    let active = true;
    void loadSavedLanguage().then((saved) => {
      const start = saved ?? getDeviceLanguage();
      // Keep the stored layout direction in step with the language for the next launch.
      applyLayoutDirection(start);
      if (!active || !saved) return;
      setTextLanguage(saved);
      setLanguage(saved);
    });
    return () => {
      active = false;
    };
  }, []);

  const changeLanguage = useCallback(async (next: SharedLanguage) => {
    setTextLanguage(next);
    setLanguage(next);
    await saveLanguage(next);
    // Switching between Arabic and a left-to-right language needs the app reopened.
    if (applyLayoutDirection(next)) Alert.alert(text.restartTitle, text.restartMessage);
  }, []);

  return { language, changeLanguage };
}

export type AppLanguage = ReturnType<typeof useAppLanguage>;

export default function App() {
  const session = useSession();
  const appLanguage = useAppLanguage();
  return (
    <Fragment key={appLanguage.language}>
      <StatusBar style="dark" />
      {!apiUrl ? (
        <SafeAreaView style={styles.safeArea}>
          <Text style={[styles.body, { padding: 24 }]}>{text.setupMissing}</Text>
        </SafeAreaView>
      ) : !session.ready ? (
        <SafeAreaView style={styles.safeArea}>
          <Loading />
        </SafeAreaView>
      ) : session.profile ? (
        <SignedIn session={session} appLanguage={appLanguage} />
      ) : (
        <SignInScreen session={session} appLanguage={appLanguage} />
      )}
    </Fragment>
  );
}

function SignedIn({ session, appLanguage }: { session: Session; appLanguage: AppLanguage }) {
  const [restaurantId, setRestaurantId] = useState<string | null | undefined>(undefined);
  const [details, setDetails] = useState<RestaurantDetails | null>(null);
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const route = routes.at(-1);
  const push = (next: Route) => setRoutes((current) => [...current, next]);
  const back = useCallback(() => setRoutes((current) => current.slice(0, -1)), []);

  // Bumping these reloads the restaurant list or the open restaurant.
  const [restaurantsVersion, setRestaurantsVersion] = useState(0);
  const [detailsVersion, setDetailsVersion] = useState(0);
  const loadRestaurants = () => setRestaurantsVersion((version) => version + 1);
  const loadDetails = () => setDetailsVersion((version) => version + 1);
  const signOut = useEffectEvent(() => void session.signOut());
  /** Opens a menu; null opens the restaurant's only menu, creating it the first time. */
  const openMenu = async (menuId: string | null) => {
    if (menuId) return push({ name: 'menu', menuId });
    if (!details) return;
    const existing = details.menus[0];
    if (existing) return push({ name: 'menu', menuId: existing.id });
    const created = await api.createMenu(details.restaurant.id, defaultMenuName);
    if (!created.ok) return setFailure(created);
    loadDetails();
    push({ name: 'menu', menuId: created.menu.id });
  };

  /** A new restaurant goes straight on to uploading its menu. */
  const startRestaurant = async (restaurant: Restaurant) => {
    const created = await api.createMenu(restaurant.id, defaultMenuName);
    setRestaurantId(restaurant.id);
    if (created.ok) push({ name: 'menu', menuId: created.menu.id });
  };

  useEffect(() => {
    let active = true;
    void (async () => {
      const result = await api.listRestaurants();
      if (!active) return;
      if (!result.ok) {
        if (result.code === 'authentication_required') signOut();
        else setFailure(result);
        return;
      }
      setFailure(null);
      // One restaurant per subscription for now (docs/restaurants.md).
      setRestaurantId(result.restaurants[0]?.id ?? null);
    })();
    return () => {
      active = false;
    };
  }, [restaurantsVersion]);

  useEffect(() => {
    if (!restaurantId) return;
    let active = true;
    void (async () => {
      const result = await api.getRestaurant(restaurantId);
      if (!active) return;
      if (result.ok) {
        setFailure(null);
        setDetails(result);
      } else setFailure(result);
    })();
    return () => {
      active = false;
    };
  }, [restaurantId, detailsVersion]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (routes.length === 0) return false;
      back();
      return true;
    });
    return () => subscription.remove();
  }, [routes.length, back]);

  if (route?.name === 'account') {
    return (
      <AccountScreen
        session={session}
        appLanguage={appLanguage}
        restaurant={details && details.restaurant.id === restaurantId ? details.restaurant : null}
        onBack={back}
      />
    );
  }

  if (failure) {
    return (
      <Screen title={text.appName}>
        <Message kind="error">{errorMessage(failure)}</Message>
        <Button label={text.retry} onPress={() => (restaurantId ? loadDetails() : loadRestaurants())} />
        <Button kind="link" icon="user" label={text.account} onPress={() => push({ name: 'account' })} />
      </Screen>
    );
  }
  if (restaurantId === undefined) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Loading />
      </SafeAreaView>
    );
  }
  if (restaurantId === null) {
    return (
      <CreateRestaurantScreen
        onCreated={(restaurant) => void startRestaurant(restaurant)}
        onAccount={() => push({ name: 'account' })}
      />
    );
  }
  // Details of a restaurant just deleted or replaced count as not loaded yet.
  if (!details || details.restaurant.id !== restaurantId) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Loading />
      </SafeAreaView>
    );
  }

  const refresh = loadDetails;
  switch (route?.name) {
    case 'menu':
      return (
        <MenuEditorScreen
          key={route.menuId}
          details={details}
          menuId={route.menuId}
          onChanged={refresh}
          onBack={back}
        />
      );
    case 'languages':
      return (
        <LanguagesScreen
          details={details}
          onBack={back}
          onSaved={() => {
            refresh();
            back();
          }}
        />
      );
    case 'qr':
      return <QrScreen restaurant={details.restaurant} onBack={back} />;
    case 'subscription':
      return (
        <SubscriptionScreen
          details={details}
          userId={session.profile?.userId ?? ''}
          onChanged={refresh}
          onBack={back}
        />
      );
    default:
      return (
        <RestaurantScreen
          details={details}
          onChanged={refresh}
          onDeleted={() => setRestaurantId(null)}
          openMenu={(menuId) => void openMenu(menuId)}
          openLanguages={() => push({ name: 'languages' })}
          openQr={() => push({ name: 'qr' })}
          openAccount={() => push({ name: 'account' })}
          openSubscription={() => push({ name: 'subscription' })}
        />
      );
  }
}
