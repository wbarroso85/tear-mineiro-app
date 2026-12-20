import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  Platform,
  Image,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useStore } from '../context/StoreContext';
import { supabase } from '../services/supabase';
import {
  formatCurrency,
  formatDateBR,
  getTodayBR,
  parseDateBRToISO,
} from '../utils/formatters';

function getFirstDayOfMonthBR() {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, '0');
  const ano = now.getFullYear();
  return `01/${mes}/${ano}`;
}

const comprimirImagemWeb = (file, maxWidth = 1000, quality = 0.78) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let { width, height } = img;

        if (width > maxWidth || height > maxWidth) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxWidth) / height);
            height = maxWidth;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Falha ao comprimir imagem'));
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

export default function PedidosAgendaScreen() {
  const {
    pedidos,
    parcelas,
    marcarParcelaComoPaga,
    deletePedido,
    updatePedidoFotoEntrega,
  } = useStore();
  const [abaAtiva, setAbaAtiva] = useState('AGENDA');

  const [dataInicioBR, setDataInicioBR] = useState(getFirstDayOfMonthBR());
  const [dataFimBR, setDataFimBR] = useState(getTodayBR());
  const [filtroAplicado, setFiltroAplicado] = useState({
    inicioISO: parseDateBRToISO(getFirstDayOfMonthBR()),
    fimISO: parseDateBRToISO(getTodayBR()),
  });

  const [enviandoFotoId, setEnviandoFotoId] = useState(null);
  const [fotoModalUrl, setFotoModalUrl] = useState('');
  const [fotoModalTitulo, setFotoModalTitulo] = useState('');
  const pedidoAlvoFotoRef = useRef(null);
  const cameraInputRef = useRef(null);
  const galeriaInputRef = useRef(null);

  const parcelasOrdenadas = [...parcelas].sort((a, b) => {
    if (a.paga !== b.paga) return a.paga ? 1 : -1;
    return a.vencimentoISO.localeCompare(b.vencimentoISO);
  });

  const abrirCameraPedido = (pedido) => {
    pedidoAlvoFotoRef.current = pedido;
    cameraInputRef.current?.click();
  };

  const abrirGaleriaPedido = (pedido) => {
    pedidoAlvoFotoRef.current = pedido;
    galeriaInputRef.current?.click();
  };

  const handleFotoEntregaSelecionada = async (event) => {
    const file = event?.target?.files?.[0];
    const pedidoAlvo = pedidoAlvoFotoRef.current;
    if (!file || !pedidoAlvo) return;

    try {
      setEnviandoFotoId(pedidoAlvo.id);
      const blobComprimido = await comprimirImagemWeb(file, 1000, 0.78);
      const fileName = `entrega-${pedidoAlvo.codigo}-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('produtos')
        .upload(fileName, blobComprimido, {
          contentType: 'image/jpeg',
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('produtos').getPublicUrl(fileName);
      await updatePedidoFotoEntrega(pedidoAlvo.id, data.publicUrl);
    } catch (err) {
      console.error(err);
      Alert.alert('Erro na foto', err.message || 'Não foi possível enviar a foto de entrega.');
    } finally {
      setEnviandoFotoId(null);
      pedidoAlvoFotoRef.current = null;
      if (event?.target) event.target.value = '';
    }
  };

  const confirmarPagamento = (parcela) => {
    const mensagem = `Marcar parcela ${parcela.numeroParcela}/${parcela.totalParcelas} de ${parcela.clienteNome} (${formatCurrency(
      parcela.valor
    )}) como PAGA?`;

    if (Platform.OS === 'web') {
      if (window.confirm(mensagem)) {
        marcarParcelaComoPaga(parcela.id);
      }
      return;
    }

    Alert.alert('Confirmar Recebimento', mensagem, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Confirmar Pagamento',
        onPress: () => marcarParcelaComoPaga(parcela.id),
      },
    ]);
  };

  const confirmarExclusaoPedido = (pedido) => {
    const msg = `Excluir o pedido ${pedido.codigo} de ${pedido.clienteNome} (${formatCurrency(
      pedido.total
    )})?\n\nOs itens serão devolvidos ao estoque e as parcelas vinculadas serão removidas.`;

    if (Platform.OS === 'web') {
      if (window.confirm(msg)) {
        deletePedido(pedido.id, true);
      }
      return;
    }

    Alert.alert('Excluir Pedido', msg, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir Pedido',
        style: 'destructive',
        onPress: () => deletePedido(pedido.id, true),
      },
    ]);
  };

  const aplicarFiltroRelatorio = () => {
    const inicioISO = parseDateBRToISO(dataInicioBR);
    const fimISO = parseDateBRToISO(dataFimBR);
    if (!inicioISO || !fimISO || inicioISO.length < 10 || fimISO.length < 10) {
      Alert.alert('Data inválida', 'Informe as datas no formato DD/MM/AAAA.');
      return;
    }
    if (inicioISO > fimISO) {
      Alert.alert('Período inválido', 'A data inicial não pode ser maior que a data final.');
      return;
    }
    setFiltroAplicado({ inicioISO, fimISO });
  };

  const relatorioDados = useMemo(() => {
    const filtrados = pedidos.filter((p) => {
      const dataPedido = (p.dataISO || '').split('T')[0];
      return (
        dataPedido >= filtroAplicado.inicioISO &&
        dataPedido <= filtroAplicado.fimISO
      );
    });

    const faturamentoTotal = filtrados.reduce(
      (acc, p) => acc + (Number(p.total) || 0),
      0
    );
    const qtdVendas = filtrados.length;
    const ticketMedio = qtdVendas > 0 ? faturamentoTotal / qtdVendas : 0;

    const porForma = filtrados.reduce((acc, p) => {
      const forma = p.formaPagamento || 'Outros';
      acc[forma] = (acc[forma] || 0) + (Number(p.total) || 0);
      return acc;
    }, {});

    return {
      filtrados,
      faturamentoTotal,
      qtdVendas,
      ticketMedio,
      porForma,
    };
  }, [pedidos, filtroAplicado]);

  const exportarCSVRelatorio = async () => {
    if (relatorioDados.filtrados.length === 0) {
      Alert.alert('Sem dados', 'Não há pedidos no período selecionado para exportar.');
      return;
    }

    try {
      const cabecalho = [
        'Codigo_Pedido',
        'Data',
        'Cliente',
        'Itens',
        'Forma_Pagamento',
        'Status',
        'Total_R$',
      ].join(';');

      const linhas = relatorioDados.filtrados.map((p) => {
        const itensTexto = p.itens
          .map((i) => `${i.quantidade}x ${i.nome}`)
          .join(' | ')
          .replace(/;/g, ',');
        const valorFormatado = (Number(p.total) || 0)
          .toFixed(2)
          .replace('.', ',');
        return [
          p.codigo,
          formatDateBR(p.dataISO),
          `"${(p.clienteNome || '').replace(/"/g, '')}"`,
          `"${itensTexto}"`,
          `"${p.formaPagamento || ''}"`,
          `"${p.statusPagamento || ''}"`,
          valorFormatado,
        ].join(';');
      });

      const csvConteudo = '\uFEFF' + [cabecalho, ...linhas].join('\n');
      const nomeArquivo = `relatorio_vendas_${filtroAplicado.inicioISO}_a_${filtroAplicado.fimISO}.csv`;

      if (Platform.OS === 'web') {
        const blob = new Blob([csvConteudo], {
          type: 'text/csv;charset=utf-8;',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = nomeArquivo;
        link.click();
        URL.revokeObjectURL(url);
        return;
      }

      const caminho = `${FileSystem.cacheDirectory}${nomeArquivo}`;
      await FileSystem.writeAsStringAsync(caminho, csvConteudo, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      await Sharing.shareAsync(caminho, {
        mimeType: 'text/csv',
        dialogTitle: 'Exportar Relatório de Vendas (Excel)',
      });
    } catch (erro) {
      Alert.alert('Erro ao exportar', erro.message);
    }
  };

  const renderParcela = ({ item }) => {
    const hojeISO = new Date().toISOString().split('T')[0];
    const atrasada = !item.paga && item.vencimentoISO < hojeISO;

    return (
      <View
        style={[
          styles.card,
          item.paga && styles.cardPago,
          atrasada && styles.cardAtrasado,
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={styles.vencimentoText}>
            Vencimento: {formatDateBR(item.vencimentoISO)}
          </Text>
          <View
            style={[
              styles.badge,
              item.paga
                ? styles.badgeGreen
                : atrasada
                ? styles.badgeRed
                : styles.badgeYellow,
            ]}
          >
            <Text style={styles.badgeText}>
              {item.paga ? 'PAGA' : atrasada ? 'ATRASADA' : 'A RECEBER'}
            </Text>
          </View>
        </View>

        <Text style={styles.clienteNome}>{item.clienteNome}</Text>
        <Text style={styles.subInfo}>
          Pedido {item.codigoPedido} • Parcela {item.numeroParcela} de{' '}
          {item.totalParcelas}
        </Text>

        <View style={styles.footerRow}>
          <Text style={styles.valorParcela}>{formatCurrency(item.valor)}</Text>

          {!item.paga ? (
            <TouchableOpacity
              style={styles.btnPagar}
              onPress={() => confirmarPagamento(item)}
            >
              <Ionicons name="checkmark-done" size={18} color="#FFF" />
              <Text style={styles.btnPagarText}>Marcar como Paga</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.pagoEmText}>
              Pago em {formatDateBR(item.dataPagamentoISO)}
            </Text>
          )}
        </View>
      </View>
    );
  };

  const renderPedido = ({ item }) => {
    const enviandoEstaFoto = enviandoFotoId === item.id;

    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.pedidoCodigo}>{item.codigo}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={styles.subInfo}>{formatDateBR(item.dataISO)}</Text>
            <TouchableOpacity
              style={styles.btnDeleteIcon}
              onPress={() => confirmarExclusaoPedido(item)}
            >
              <Ionicons name="trash-outline" size={17} color="#D90429" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.clienteNome}>{item.clienteNome}</Text>

        <View style={styles.itensList}>
          {item.itens.map((prod, index) => (
            <Text key={index} style={styles.itemLine}>
              • {prod.quantidade}x {prod.nome} ({prod.medidasCor})
            </Text>
          ))}
        </View>

        {Platform.OS === 'web' && (
          <View style={styles.fotoEntregaBox}>
            {item.fotoEntregaUrl ? (
              <TouchableOpacity
                onPress={() => {
                  setFotoModalUrl(item.fotoEntregaUrl);
                  setFotoModalTitulo(`Comprovante • ${item.codigo} (${item.clienteNome})`);
                }}
              >
                <Image
                  source={{ uri: item.fotoEntregaUrl }}
                  style={styles.fotoEntregaThumb}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            ) : (
              <View style={styles.fotoEntregaPlaceholder}>
                <Ionicons name="camera-outline" size={20} color="#6B7280" />
              </View>
            )}

            <View style={{ flex: 1 }}>
              <Text style={styles.fotoEntregaLabel}>
                {item.fotoEntregaUrl ? 'Prova de entrega anexada' : 'Foto de entrega (opcional)'}
              </Text>
              {enviandoEstaFoto ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <ActivityIndicator size="small" color="#1E5631" />
                  <Text style={styles.subInfo}>Enviando foto...</Text>
                </View>
              ) : (
                <View style={styles.fotoEntregaBtns}>
                  <TouchableOpacity
                    style={[styles.btnFotoMini, styles.btnFotoCamera]}
                    onPress={() => abrirCameraPedido(item)}
                  >
                    <Ionicons name="camera-outline" size={14} color="#FFF" />
                    <Text style={styles.btnFotoCameraText}>
                      {item.fotoEntregaUrl ? 'Refazer' : 'Tirar Foto'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.btnFotoMini}
                    onPress={() => abrirGaleriaPedido(item)}
                  >
                    <Ionicons name="image-outline" size={14} color="#1E5631" />
                    <Text style={styles.btnFotoMiniText}>Galeria</Text>
                  </TouchableOpacity>

                  {item.fotoEntregaUrl ? (
                    <TouchableOpacity
                      style={styles.btnFotoMini}
                      onPress={() => {
                        setFotoModalUrl(item.fotoEntregaUrl);
                        setFotoModalTitulo(`Comprovante • ${item.codigo} (${item.clienteNome})`);
                      }}
                    >
                      <Ionicons name="expand-outline" size={14} color="#1E5631" />
                      <Text style={styles.btnFotoMiniText}>Ver</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              )}
            </View>
          </View>
        )}

        <View style={styles.footerRow}>
          <View>
            <Text style={styles.subInfo}>{item.formaPagamento}</Text>
            <Text style={styles.valorParcela}>{formatCurrency(item.total)}</Text>
          </View>
          <View
            style={[
              styles.badge,
              item.statusPagamento === 'Parcelado (Em aberto)'
                ? styles.badgeYellow
                : styles.badgeGreen,
            ]}
          >
            <Text style={styles.badgeText}>{item.statusPagamento}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {Platform.OS === 'web' && (
        <>
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            style={{ display: 'none' }}
            onChange={handleFotoEntregaSelecionada}
          />
          <input
            ref={galeriaInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleFotoEntregaSelecionada}
          />
        </>
      )}

      <View style={styles.tabSwitch}>
        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'AGENDA' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('AGENDA')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'AGENDA' && styles.switchTextActive,
            ]}
          >
            Parcelas ({parcelas.filter((p) => !p.paga).length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'PEDIDOS' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('PEDIDOS')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'PEDIDOS' && styles.switchTextActive,
            ]}
          >
            Pedidos ({pedidos.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.switchBtn, abaAtiva === 'RELATORIO' && styles.switchBtnActive]}
          onPress={() => setAbaAtiva('RELATORIO')}
        >
          <Text
            style={[
              styles.switchText,
              abaAtiva === 'RELATORIO' && styles.switchTextActive,
            ]}
          >
            Relatório
          </Text>
        </TouchableOpacity>
      </View>

      {abaAtiva === 'AGENDA' && (
        <FlatList
          data={parcelasOrdenadas}
          keyExtractor={(item) => item.id}
          renderItem={renderParcela}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Nenhuma parcela registrada.</Text>
          }
        />
      )}

      {abaAtiva === 'PEDIDOS' && (
        <FlatList
          data={pedidos}
          keyExtractor={(item) => item.id}
          renderItem={renderPedido}
          ListEmptyComponent={
            <Text style={styles.emptyText}>Nenhum pedido finalizado ainda.</Text>
          }
        />
      )}

      {abaAtiva === 'RELATORIO' && (
        <ScrollView contentContainerStyle={{ paddingBottom: 30 }}>
          <View style={styles.filterBox}>
            <Text style={styles.filterTitle}>Filtrar Vendas por Período</Text>
            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 6 }}>
                <Text style={styles.inputLabel}>Data Inicial</Text>
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  value={dataInicioBR}
                  onChangeText={setDataInicioBR}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 6 }}>
                <Text style={styles.inputLabel}>Data Final</Text>
                <TextInput
                  style={styles.input}
                  placeholder="DD/MM/AAAA"
                  value={dataFimBR}
                  onChangeText={setDataFimBR}
                />
              </View>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={styles.btnFiltrar}
                onPress={aplicarFiltroRelatorio}
              >
                <Ionicons name="search" size={16} color="#FFF" />
                <Text style={styles.btnFiltrarText}>Gerar Relatório</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.btnExportar}
                onPress={exportarCSVRelatorio}
              >
                <Ionicons name="download-outline" size={16} color="#1E5631" />
                <Text style={styles.btnExportarText}>Exportar Excel</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Faturamento</Text>
              <Text style={styles.kpiValue}>
                {formatCurrency(relatorioDados.faturamentoTotal)}
              </Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Vendas / Ticket</Text>
              <Text style={styles.kpiValueSmall}>
                {relatorioDados.qtdVendas} un. •{' '}
                {formatCurrency(relatorioDados.ticketMedio)}
              </Text>
            </View>
          </View>

          {Object.keys(relatorioDados.porForma).length > 0 && (
            <View style={styles.card}>
              <Text style={styles.sectionMiniTitle}>Por Forma de Pagamento</Text>
              {Object.entries(relatorioDados.porForma).map(([forma, valor]) => (
                <View key={forma} style={styles.formaRow}>
                  <Text style={styles.subInfo}>{forma}</Text>
                  <Text style={styles.formaValor}>{formatCurrency(valor)}</Text>
                </View>
              ))}
            </View>
          )}

          <Text style={styles.sectionMiniTitle}>
            Pedidos no Período ({relatorioDados.filtrados.length})
          </Text>

          {relatorioDados.filtrados.length === 0 ? (
            <Text style={styles.emptyText}>
              Nenhuma venda encontrada nesse intervalo de datas.
            </Text>
          ) : (
            relatorioDados.filtrados.map((item) => (
              <View key={item.id}>{renderPedido({ item })}</View>
            ))
          )}
        </ScrollView>
      )}

      <Modal
        visible={Boolean(fotoModalUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setFotoModalUrl('')}
      >
        <View style={styles.fotoModalOverlay}>
          <View style={styles.fotoModalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.fotoModalTitle} numberOfLines={1}>
                {fotoModalTitulo}
              </Text>
              <TouchableOpacity
                style={styles.btnFecharModal}
                onPress={() => setFotoModalUrl('')}
              >
                <Ionicons name="close" size={22} color="#1F2937" />
              </TouchableOpacity>
            </View>
            {fotoModalUrl ? (
              <Image
                source={{ uri: fotoModalUrl }}
                style={styles.fotoModalImg}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F5', padding: 14 },
  tabSwitch: {
    flexDirection: 'row',
    backgroundColor: '#E5E7EB',
    borderRadius: 10,
    padding: 4,
    marginBottom: 14,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  switchBtnActive: { backgroundColor: '#1E5631' },
  switchText: { fontWeight: 'bold', color: '#4B5563', fontSize: 12 },
  switchTextActive: { color: '#FFF' },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
    borderLeftWidth: 5,
    borderLeftColor: '#1E5631',
  },
  cardPago: { opacity: 0.75, borderLeftColor: '#10B981' },
  cardAtrasado: { borderLeftColor: '#D90429', backgroundColor: '#FFF8F8' },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  btnDeleteIcon: {
    backgroundColor: '#FEE2E2',
    padding: 5,
    borderRadius: 8,
  },
  vencimentoText: { fontWeight: 'bold', fontSize: 14, color: '#1F2937' },
  pedidoCodigo: { fontWeight: 'bold', fontSize: 14, color: '#1E5631' },
  clienteNome: { fontSize: 16, fontWeight: 'bold', color: '#111827', marginTop: 2 },
  subInfo: { fontSize: 13, color: '#6B7280' },
  itensList: {
    backgroundColor: '#F9FAFB',
    padding: 8,
    borderRadius: 8,
    marginVertical: 8,
  },
  itemLine: { fontSize: 13, color: '#374151', marginBottom: 2 },
  fotoEntregaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F4F8F5',
    borderWidth: 1,
    borderColor: '#D1E7D8',
    borderRadius: 10,
    padding: 8,
    marginBottom: 4,
  },
  fotoEntregaThumb: {
    width: 54,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
  },
  fotoEntregaPlaceholder: {
    width: 54,
    height: 54,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fotoEntregaLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E5631',
    marginBottom: 6,
  },
  fotoEntregaBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  btnFotoMini: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
  },
  btnFotoMiniText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#1E5631',
  },
  btnFotoCamera: {
    backgroundColor: '#1E5631',
  },
  btnFotoCameraText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#FFF',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  valorParcela: { fontSize: 17, fontWeight: 'bold', color: '#1E5631' },
  btnPagar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E5631',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  btnPagarText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  pagoEmText: { color: '#059669', fontWeight: '600', fontSize: 13 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeGreen: { backgroundColor: '#D1FAE5' },
  badgeYellow: { backgroundColor: '#FEF3C7' },
  badgeRed: { backgroundColor: '#FEE2E2' },
  badgeText: { fontSize: 11, fontWeight: 'bold', color: '#1F2937' },
  emptyText: { textAlign: 'center', color: '#6B7280', marginTop: 24, fontSize: 14 },
  filterBox: {
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 12,
    marginBottom: 12,
    elevation: 1,
  },
  filterTitle: {
    fontWeight: 'bold',
    fontSize: 14,
    color: '#1E5631',
    marginBottom: 10,
  },
  rowInputs: { flexDirection: 'row' },
  inputLabel: { fontSize: 12, color: '#4B5563', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
    backgroundColor: '#F9FAFB',
    marginBottom: 10,
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  btnFiltrar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#1E5631',
    paddingVertical: 10,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  btnFiltrarText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
  btnExportar: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#E8F3EE',
    borderWidth: 1,
    borderColor: '#1E5631',
    paddingVertical: 10,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  btnExportarText: { color: '#1E5631', fontWeight: 'bold', fontSize: 13 },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  kpiCard: {
    flex: 1,
    backgroundColor: '#E8F3EE',
    padding: 12,
    borderRadius: 10,
  },
  kpiLabel: { fontSize: 12, color: '#374151', fontWeight: '600' },
  kpiValue: { fontSize: 18, fontWeight: 'bold', color: '#1E5631', marginTop: 2 },
  kpiValueSmall: { fontSize: 14, fontWeight: 'bold', color: '#1E5631', marginTop: 4 },
  sectionMiniTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#374151',
    marginBottom: 8,
  },
  formaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  formaValor: { fontWeight: 'bold', color: '#1F2937', fontSize: 13 },
  fotoModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 16,
  },
  fotoModalCard: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    padding: 14,
    maxHeight: '85%',
  },
  fotoModalTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1E5631',
    marginRight: 8,
  },
  btnFecharModal: {
    padding: 4,
  },
  fotoModalImg: {
    width: '100%',
    height: 380,
    borderRadius: 10,
    marginTop: 8,
    backgroundColor: '#111827',
  },
});
