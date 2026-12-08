import React, { useEffect } from 'react';
import { Platform, View, ActivityIndicator, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';

import { StoreProvider, useStore } from './src/context/StoreContext';
import PdvScreen from './src/screens/PdvScreen';
import PedidosAgendaScreen from './src/screens/PedidosAgendaScreen';
import ClientesScreen from './src/screens/ClientesScreen';
import ClienteDetalhesScreen from './src/screens/ClienteDetalhesScreen';
import EstoqueScreen from './src/screens/EstoqueScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const BRAND_GREEN = '#346339';

function ClientesStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ClientesLista" component={ClientesScreen} />
      <Stack.Screen name="ClienteDetalhes" component={ClienteDetalhesScreen} />
    </Stack.Navigator>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();
  const { loading } = useStore();

  const isWeb = Platform.OS === 'web';
  const bottomPadding = isWeb ? 38 : Math.max(insets.bottom, 8);
  const tabBarHeight = isWeb ? 102 : 60 + bottomPadding;

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7F5' }}>
        <ActivityIndicator size="large" color={BRAND_GREEN} />
        <Text style={{ marginTop: 12, color: BRAND_GREEN, fontWeight: '600' }}>
          Carregando Tear Mineiro...
        </Text>
      </View>
    );
  }

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: BRAND_GREEN,
        tabBarInactiveTintColor: '#666666',
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#E0E0E0',
          height: tabBarHeight,
          paddingTop: 8,
          paddingBottom: bottomPadding,
          elevation: 8,
        },
        tabBarItemStyle: {
          justifyContent: 'center',
          alignItems: 'center',
          paddingVertical: 2,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarIcon: ({ focused, color }) => {
          let iconName = 'ellipse';
          if (route.name === 'Nova Compra') {
            iconName = focused ? 'cart' : 'cart-outline';
          } else if (route.name === 'Pedidos') {
            iconName = focused ? 'receipt' : 'receipt-outline';
          } else if (route.name === 'Clientes') {
            iconName = focused ? 'people' : 'people-outline';
          } else if (route.name === 'Estoque') {
            iconName = focused ? 'cube' : 'cube-outline';
          }
          return <Ionicons name={iconName} size={23} color={color} />;
        },
      })}
    >
      <Tab.Screen name="Nova Compra" component={PdvScreen} />
      <Tab.Screen name="Pedidos" component={PedidosAgendaScreen} />
      <Tab.Screen name="Clientes" component={ClientesStack} />
      <Tab.Screen name="Estoque" component={EstoqueScreen} />
    </Tab.Navigator>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
  });

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Tear Mineiro';

      const ensureLink = (rel, href, extra = {}) => {
        let el = document.querySelector(`link[rel="${rel}"]`);
        if (!el) {
          el = document.createElement('link');
          el.rel = rel;
          document.head.appendChild(el);
        }
        el.href = href;
        Object.entries(extra).forEach(([k, v]) => el.setAttribute(k, v));
      };

      const ensureMeta = (name, content) => {
        let el = document.querySelector(`meta[name="${name}"]`);
        if (!el) {
          el = document.createElement('meta');
          el.name = name;
          document.head.appendChild(el);
        }
        el.content = content;
      };

      ensureLink('manifest', '/manifest.json');
      ensureLink('icon', '/icon-192.png', { type: 'image/png' });
      ensureLink('apple-touch-icon', '/icon-192.png');
      ensureMeta('theme-color', BRAND_GREEN);
      ensureMeta('apple-mobile-web-app-capable', 'yes');
      ensureMeta('apple-mobile-web-app-status-bar-style', 'black-translucent');
      ensureMeta('apple-mobile-web-app-title', 'Tear Mineiro');
    }
  }, []);

  if (!fontsLoaded && Platform.OS !== 'web') {
    return null;
  }

  return (
    <SafeAreaProvider>
      <StoreProvider>
        <NavigationContainer>
          <MainTabs />
        </NavigationContainer>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
