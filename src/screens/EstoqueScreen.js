import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Modal,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../context/StoreContext';
import { formatCurrency } from '../utils/formatters';

export default function EstoqueScreen() {
  const { produtos, addProduto, updateEstoqueQuantidade, deleteProduto } = useStore();
  const [busca, setBusca] = useState('');
  const [modalVisible, setModalVisible] = useState(false);

  const [nome, setNome] = useState('');
  const [medidasCor, setMedidasCor] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [valorCusto, setValorCusto] = useState('');

  const produtosFiltrados = produtos.filter(
    (p) =>
      p.nome.toLowerCase().includes(busca.toLowerCase()) ||
      p.codigo.toLowerCase().includes(busca.toLowerCase()) ||
      p.medidasCor.toLowerCase().includes(busca.toLowerCase())
  );

  const custoNumerico = parseFloat(valorCusto.replace(/\./g, '').replace(',', '.')) || 0;
  const vendaPreview = Number((custoNumerico * 2.2).toFixed(2));

  const handleSalvar = async () => {
    if (!nome.trim() || !medidasCor.trim() || !valorCusto.trim()) {
      Alert.alert('Campos obrigatórios', 'Preencha modelo/item, medidas/cor e valor de custo.');
      return;
    }
    await addProduto({
      nome,
      medidasCor,
      quantidade,
      valorCusto: custoNumerico,
      valorVenda: vendaPreview,
    });
    setNome('');
    setMedidasCor('');
    setQuantidade('');
    setValorCusto('');
    setModalVisible(false);
  };

  const confirmarExclusaoItem = (item) => {
    const msg = `Deseja excluir permanentemente o item ${item.codigo} - ${item.nome}?`;
    if (Platform.OS === 'web') {
      if (window.confirm(msg)) {
        deleteProduto(item.id);
      }
      return;
    }
    Alert.alert('Excluir Item', msg, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => deleteProduto(item.id) },
    ]);
  };

  const renderItem = ({ item }) => {
    const semEstoque = item.quantidade === 0;
    const valorVendaExibido =
      item.valorVenda > 0 ? item.valorVenda : Number((item.valorCusto * 2.2).toFixed(2));

    return (
      <View style={[styles.card, semEstoque && styles.cardZero]}>
        <View style={styles.cardHeader}>
          <View style={styles.badgeCodigo}>
            <Text style={styles.badgeCodigoText}>{item.codigo}</Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {semEstoque ? (
              <View style={styles.badgeAlerta}>
                <Ionicons name="warning" size={14} color="#FFF" />
                <Text style={styles.badgeAlertaText}>ESTOQUE ZERADO</Text>
              </View>
            ) : (
              <Text style={styles.qtdText}>Qtd: {item.quantidade} un.</Text>
            )}

            <TouchableOpacity
              style={styles.btnDeleteIcon}
              onPress={() => confirmarExclusaoItem(item)}
            >
              <Ionicons name="trash-outline" size={18} color="#D90429" />
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.produtoNome}>{item.nome}</Text>
        <Text style={styles.produtoDetalhes}>{item.medidasCor}</Text>

        <View style={styles.valoresRow}>
          <View>
            <Text style={styles.labelValor}>Custo</Text>
            <Text style={styles.valorCusto}>{formatCurrency(item.valorCusto)}</Text>
          </View>
          <View style={styles.dividerVertical} />
          <View>
            <Text style={styles.labelValor}>Venda (+120%)</Text>
            <Text style={styles.valorVenda}>{formatCurrency(valorVendaExibido)}</Text>
          </View>
          <TouchableOpacity
            style={styles.btnReposicao}
            onPress={() => updateEstoqueQuantidade(item.id, item.quantidade + 1)}
          >
            <Ionicons name="add-circle-outline" size={20} color="#1E5631" />
            <Text style={styles.btnReposicaoText}>+1 un.</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#666" />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar por código (TM001) ou descrição..."
          value={busca}
          onChangeText={setBusca}
        />
        {busca.length > 0 && (
          <TouchableOpacity onPress={() => setBusca('')}>
            <Ionicons name="close-circle" size={20} color="#999" />
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={produtosFiltrados}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={
          <Text style={styles.emptyText}>Nenhum item cadastrado no estoque.</Text>
        }
      />

      <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)}>
        <Ionicons name="add" size={28} color="#FFF" />
        <Text style={styles.fabText}>Novo Item</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Cadastrar Item</Text>

            <Text style={styles.inputLabel}>Nome / Modelo do Item *</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Tapete Tear Mineiro / Manta Algodão"
              value={nome}
              onChangeText={setNome}
            />

            <Text style={styles.inputLabel}>Medidas / Cor *</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: 2,00m x 1,50m - Cru/Terracota"
              value={medidasCor}
              onChangeText={setMedidasCor}
            />

            <View style={styles.rowInputs}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.inputLabel}>Qtd. Inicial</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  keyboardType="numeric"
                  value={quantidade}
                  onChangeText={setQuantidade}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.inputLabel}>Valor de Custo (R$) *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0,00"
                  keyboardType="decimal-pad"
                  value={valorCusto}
                  onChangeText={setValorCusto}
                />
              </View>
            </View>

            <View style={styles.previewBox}>
              <Text style={styles.previewLabel}>Preço Final Calculado (+120%):</Text>
              <Text style={styles.previewValue}>{formatCurrency(vendaPreview)}</Text>
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.btnCancelar]}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.btnCancelarText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.btnSalvar]}
                onPress={handleSalvar}
              >
                <Text style={styles.btnSalvarText}>Salvar Item</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F5', padding: 14 },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 12,
    elevation: 2,
  },
  searchInput: { flex: 1, marginLeft: 8, fontSize: 15 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
    borderLeftWidth: 5,
    borderLeftColor: '#1E5631',
  },
  cardZero: {
    borderLeftColor: '#D90429',
    backgroundColor: '#FFF8F8',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  badgeCodigo: {
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeCodigoText: { color: '#1E5631', fontWeight: 'bold', fontSize: 12 },
  badgeAlerta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D90429',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  badgeAlertaText: { color: '#FFF', fontWeight: 'bold', fontSize: 11 },
  qtdText: { fontWeight: 'bold', color: '#1E5631', fontSize: 14 },
  btnDeleteIcon: {
    backgroundColor: '#FEE2E2',
    padding: 6,
    borderRadius: 8,
  },
  produtoNome: { fontSize: 16, fontWeight: 'bold', color: '#1F2937' },
  produtoDetalhes: { fontSize: 13, color: '#6B7280', marginBottom: 10 },
  valoresRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#EEE',
    paddingTop: 10,
  },
  labelValor: { fontSize: 11, color: '#6B7280' },
  valorCusto: { fontSize: 14, fontWeight: '600', color: '#4B5563' },
  valorVenda: { fontSize: 16, fontWeight: 'bold', color: '#1E5631' },
  dividerVertical: { width: 1, height: 28, backgroundColor: '#E5E7EB' },
  btnReposicao: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  btnReposicaoText: { color: '#1E5631', fontWeight: 'bold', fontSize: 12 },
  emptyText: { textAlign: 'center', color: '#6B7280', marginTop: 40, fontSize: 15 },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    backgroundColor: '#1E5631',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 30,
    elevation: 4,
    gap: 6,
  },
  fabText: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalContent: { backgroundColor: '#FFF', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#1E5631', marginBottom: 14 },
  inputLabel: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
    fontSize: 15,
  },
  rowInputs: { flexDirection: 'row' },
  previewBox: {
    backgroundColor: '#E8F3EE',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  previewLabel: { fontSize: 13, color: '#1E5631', fontWeight: '600' },
  previewValue: { fontSize: 18, fontWeight: 'bold', color: '#1E5631' },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 8 },
  btnCancelar: { backgroundColor: '#E5E7EB' },
  btnCancelarText: { color: '#374151', fontWeight: '600' },
  btnSalvar: { backgroundColor: '#1E5631' },
  btnSalvarText: { color: '#FFF', fontWeight: 'bold' },
});
