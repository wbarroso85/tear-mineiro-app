import React, { useEffect, useState, useRef } from 'react';
import {
  Platform,
  View,
  ActivityIndicator,
  Text,
  TextInput,
  Image,
  Modal,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  StyleSheet,
  Alert,
} from 'react-native';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';

import { supabase } from './src/services/supabase';
import { StoreProvider, useStore } from './src/context/StoreContext';
import PdvScreen from './src/screens/PdvScreen';
import PedidosAgendaScreen from './src/screens/PedidosAgendaScreen';
import ClientesScreen from './src/screens/ClientesScreen';
import ClienteDetalhesScreen from './src/screens/ClienteDetalhesScreen';
import EstoqueScreen from './src/screens/EstoqueScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const BRAND_GREEN = '#346339';
const LOGO_SOURCE = require('./assets/logo.png');

function getHojeLocalISO() {
  const d = new Date();
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function formatarDataBR(iso) {
  if (!iso) return '';
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

function LoginScreen() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const [erroMsg, setErroMsg] = useState('');

  const handleLogin = async () => {
    setErroMsg('');
    if (!email.trim() || !senha) {
      setErroMsg('Informe o e-mail e a senha de acesso.');
      return;
    }

    setEntrando(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password: senha,
      });

      if (error) {
        setErroMsg('E-mail ou senha incorretos.');
      }
    } catch (e) {
      setErroMsg('Erro de conexÃ£o ao tentar entrar.');
    } finally {
      setEntrando(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.loginContainer}
    >
      <View style={styles.loginCard}>
        <Image source={LOGO_SOURCE} style={styles.loginLogo} resizeMode="contain" />
        <Text style={styles.loginBrand}>Tear Mineiro</Text>
        <Text style={styles.loginSub}>Acesso restrito ao sistema de vendas</Text>

        {erroMsg ? (
          <View style={styles.loginErrorBox}>
            <Ionicons name="alert-circle" size={18} color="#C62828" />
            <Text style={styles.loginErrorText}>{erroMsg}</Text>
          </View>
        ) : null}

        <Text style={styles.loginLabel}>E-mail</Text>
        <TextInput
          style={styles.loginInput}
          placeholder="seuemail@exemplo.com"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />

        <Text style={styles.loginLabel}>Senha</Text>
        <View style={styles.senhaRow}>
          <TextInput
            style={styles.senhaInput}
            placeholder="Digite sua senha"
            secureTextEntry={!mostrarSenha}
            value={senha}
            onChangeText={setSenha}
            onSubmitEditing={handleLogin}
          />
          <TouchableOpacity
            style={styles.eyeBtn}
            onPress={() => setMostrarSenha(!mostrarSenha)}
          >
            <Ionicons
              name={mostrarSenha ? 'eye-off-outline' : 'eye-outline'}
              size={22}
              color="#555"
            />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.loginBtn, entrando && { opacity: 0.7 }]}
          onPress={handleLogin}
          disabled={entrando}
        >
          {entrando ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.loginBtnText}>Entrar no Sistema</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

function ClientesStack() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ClientesLista" component={ClientesScreen} />
      <Stack.Screen name="ClienteDetalhes" component={ClienteDetalhesScreen} />
    </Stack.Navigator>
  );
}

function MainTabs({ navigationRef }) {
  const insets = useSafeAreaInsets();
  const { loading, parcelas, marcarParcelaComoPaga } = useStore();
  const [modalVisivel, setModalVisivel] = useState(false);
  const alertaJaExibido = useRef(false);

  const isWeb = Platform.OS === 'web';
  const bottomPadding = isWeb ? 38 : Math.max(insets.bottom, 8);
  const tabBarHeight = isWeb ? 102 : 60 + bottomPadding;

  const hojeISO = getHojeLocalISO();

  const parcelasHoje = parcelas.filter(
    (p) => !p.paga && p.vencimentoISO === hojeISO
  );
  const parcelasAtrasadas = parcelas.filter(
    (p) => !p.paga && p.vencimentoISO && p.vencimentoISO < hojeISO
  );

  useEffect(() => {
    if (!loading && !alertaJaExibido.current) {
      alertaJaExibido.current = true;
      if (parcelasHoje.length > 0 || parcelasAtrasadas.length > 0) {
        setModalVisivel(true);
      }
    }
  }, [loading, parcelasHoje.length, parcelasAtrasadas.length]);

  const totalHoje = parcelasHoje.reduce((acc, p) => acc + p.valor, 0);
  const totalAtrasado = parcelasAtrasadas.reduce((acc, p) => acc + p.valor, 0);

  const handleLogout = async () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Deseja sair da conta do Tear Mineiro?')) {
        await supabase.auth.signOut();
      }
      return;
    }
    Alert.alert('Sair', 'Deseja sair da conta do Tear Mineiro?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => supabase.auth.signOut() },
    ]);
  };

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7F5' }}>
        <Image source={LOGO_SOURCE} style={styles.splashLogo} resizeMode="contain" />
        <ActivityIndicator size="large" color={BRAND_GREEN} style={{ marginTop: 14 }} />
        <Text style={{ marginTop: 10, color: BRAND_GREEN, fontWeight: '700', fontSize: 15 }}>
          Carregando Tear Mineiro...
        </Text>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#F4F6F5' }}>
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 10) }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Image source={LOGO_SOURCE} style={styles.topBarLogo} resizeMode="cover" />
          <Text style={styles.topBarTitle}>Tear Mineiro</Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={18} color="#FFFFFF" />
          <Text style={styles.logoutText}>Sair</Text>
        </TouchableOpacity>
      </View>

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

      <Modal
        visible={modalVisivel}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisivel(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="notifications" size={22} color="#FFFFFF" />
                <Text style={styles.modalTitle}>Lembrete de CobranÃ§as</Text>
              </View>
              <TouchableOpacity onPress={() => setModalVisivel(false)}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} contentContainerStyle={{ paddingBottom: 12 }}>
              {parcelasHoje.length > 0 && (
                <View style={styles.secao}>
                  <View style={styles.secaoHeader}>
                    <Text style={styles.secaoTituloHoje}>
                      Vencendo Hoje ({parcelasHoje.length})
                    </Text>
                    <Text style={styles.secaoTotalHoje}>{formatarMoeda(totalHoje)}</Text>
                  </View>

                  {parcelasHoje.map((p) => (
                    <View key={p.id} style={styles.itemCard}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.clienteNome}>{p.clienteNome}</Text>
                        <Text style={styles.parcelaInfo}>
                          {p.codigoPedido} â€¢ Parcela {p.numeroParcela}/{p.totalParcelas}
                        </Text>
                        <Text style={styles.valorHoje}>{formatarMoeda(p.valor)}</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.btnBaixa}
                        onPress={() => marcarParcelaComoPaga(p.id)}
                      >
                        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.btnBaixaText}>Receber</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {parcelasAtrasadas.length > 0 && (
                <View style={[styles.secao, { marginTop: parcelasHoje.length > 0 ? 12 : 0 }]}>
                  <View style={styles.secaoHeader}>
                    <Text style={styles.secaoTituloAtraso}>
                      Em Atraso ({parcelasAtrasadas.length})
                    </Text>
                    <Text style={styles.secaoTotalAtraso}>{formatarMoeda(totalAtrasado)}</Text>
                  </View>

                  {parcelasAtrasadas.map((p) => (
                    <View key={p.id} style={[styles.itemCard, styles.itemCardAtraso]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.clienteNome}>{p.clienteNome}</Text>
                        <Text style={styles.parcelaInfo}>
                          Venceu em {formatarDataBR(p.vencimentoISO)} â€¢ {p.numeroParcela}/{p.totalParcelas}
                        </Text>
                        <Text style={styles.valorAtraso}>{formatarMoeda(p.valor)}</Text>
                      </View>
                      <TouchableOpacity
                        style={styles.btnBaixa}
                        onPress={() => marcarParcelaComoPaga(p.id)}
                      >
                        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.btnBaixaText}>Receber</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {parcelasHoje.length === 0 && parcelasAtrasadas.length === 0 && (
                <Text style={{ textAlign: 'center', color: '#555', paddingVertical: 20 }}>
                  Nenhuma parcela pendente para hoje!
                </Text>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.btnSecundario}
                onPress={() => {
                  setModalVisivel(false);
                  if (navigationRef.isReady()) {
                    navigationRef.navigate('Pedidos');
                  }
                }}
              >
                <Text style={styles.btnSecundarioText}>Ver na Agenda</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.btnPrimario}
                onPress={() => setModalVisivel(false)}
              >
                <Text style={styles.btnPrimarioText}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  const navigationRef = useNavigationContainerRef();
  const [session, setSession] = useState(null);
  const [verificandoSessao, setVerificandoSessao] = useState(true);
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
  });

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: sessaoAtual } }) => {
      setSession(sessaoAtual);
      setVerificandoSessao(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, novaSessao) => {
      setSession(novaSessao);
    });

    return () => {
      listener?.subscription?.unsubscribe();
    };
  }, []);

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

  if ((!fontsLoaded && Platform.OS !== 'web') || verificandoSessao) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F5F7F5' }}>
        <Image source={LOGO_SOURCE} style={styles.splashLogo} resizeMode="contain" />
        <ActivityIndicator size="large" color={BRAND_GREEN} style={{ marginTop: 14 }} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      {!session ? (
        <LoginScreen />
      ) : (
        <StoreProvider>
          <NavigationContainer ref={navigationRef}>
            <MainTabs navigationRef={navigationRef} />
          </NavigationContainer>
        </StoreProvider>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loginContainer: {
    flex: 1,
    backgroundColor: '#EEF3EE',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loginCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    elevation: 6,
  },
  loginLogo: {
    width: 84,
    height: 84,
    borderRadius: 18,
    alignSelf: 'center',
    marginBottom: 12,
  },
  splashLogo: {
    width: 96,
    height: 96,
    borderRadius: 20,
  },
  loginBrand: {
    fontSize: 22,
    fontWeight: '800',
    color: BRAND_GREEN,
    textAlign: 'center',
  },
  loginSub: {
    fontSize: 13,
    color: '#666666',
    textAlign: 'center',
    marginBottom: 20,
    marginTop: 2,
  },
  loginErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
    borderWidth: 1,
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
    gap: 8,
  },
  loginErrorText: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  loginLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#333333',
    marginBottom: 5,
  },
  loginInput: {
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 15,
    marginBottom: 14,
    backgroundColor: '#FAFAFA',
  },
  senhaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 10,
    backgroundColor: '#FAFAFA',
    marginBottom: 20,
  },
  senhaInput: {
    flex: 1,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 15,
  },
  eyeBtn: {
    paddingHorizontal: 12,
  },
  loginBtn: {
    backgroundColor: BRAND_GREEN,
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  topBar: {
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topBarLogo: {
    width: 30,
    height: 30,
    borderRadius: 7,
    backgroundColor: '#FFFFFF',
  },
  topBarTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 4,
  },
  logoutText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '82%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 10,
  },
  modalHeader: {
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  modalBody: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  secao: {
    marginBottom: 8,
  },
  secaoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  secaoTituloHoje: {
    fontSize: 14,
    fontWeight: '700',
    color: BRAND_GREEN,
  },
  secaoTotalHoje: {
    fontSize: 14,
    fontWeight: '700',
    color: BRAND_GREEN,
  },
  secaoTituloAtraso: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62828',
  },
  secaoTotalAtraso: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62828',
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F8F4',
    borderWidth: 1,
    borderColor: '#D5E5D6',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  itemCardAtraso: {
    backgroundColor: '#FFF5F5',
    borderColor: '#F5C6CB',
  },
  clienteNome: {
    fontSize: 14,
    fontWeight: '700',
    color: '#222222',
  },
  parcelaInfo: {
    fontSize: 12,
    color: '#555555',
    marginTop: 2,
  },
  valorHoje: {
    fontSize: 14,
    fontWeight: '700',
    color: BRAND_GREEN,
    marginTop: 3,
  },
  valorAtraso: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62828',
    marginTop: 3,
  },
  btnBaixa: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_GREEN,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 4,
  },
  btnBaixaText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
    borderTopColor: '#EEEEEE',
    backgroundColor: '#FAFAFA',
  },
  btnSecundario: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BRAND_GREEN,
    alignItems: 'center',
  },
  btnSecundarioText: {
    color: BRAND_GREEN,
    fontWeight: '700',
    fontSize: 14,
  },
  btnPrimario: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: BRAND_GREEN,
    alignItems: 'center',
  },
  btnPrimarioText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
