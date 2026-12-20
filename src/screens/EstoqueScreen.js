import React, { useState, useRef } from 'react';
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
  Image,
  ScrollView,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../context/StoreContext';
import { formatCurrency } from '../utils/formatters';
import { supabase } from '../services/supabase';

const comprimirImagemWeb = (file, maxWidth = 800, quality = 0.75) => {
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

const parseMoeda = (valor) => {
  const texto = String(valor || '').trim();
  if (!texto) return 0;
  // Aceita tanto "120,50" quanto "1.200,50" ou "120.50"
  const normalizado = texto.includes(',')
    ? texto.replace(/\./g, '').replace(',', '.')
    : texto;
  return parseFloat(normalizado) || 0;
};

const formatarNumeroParaInput = (valor) => {
  const num = Number(valor);
  if (!Number.isFinite(num) || num <= 0) return '';
  return num.toFixed(2).replace('.', ',');
};

export default function EstoqueScreen() {
  const { produtos, addProduto, updateProduto, updateEstoqueQuantidade, deleteProduto } = useStore();
  const [busca, setBusca] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [produtoEditando, setProdutoEditando] = useState(null);

  const [nome, setNome] = useState('');
  const [medidasCor, setMedidasCor] = useState('');
  const [quantidade, setQuantidade] = useState('');
  const [valorCusto, setValorCusto] = useState('');
  const [valorVenda, setValorVenda] = useState('');
  const [descricao, setDescricao] = useState('');
  const [ativoCatalogo, setAtivoCatalogo] = useState(true);

  const [fotoBlob, setFotoBlob] = useState(null);
  const [fotoPreview, setFotoPreview] = useState('');
  const [salvando, setSalvando] = useState(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const produtosFiltrados = produtos.filter(
    (p) =>
      p.nome.toLowerCase().includes(busca.toLowerCase()) ||
      p.codigo.toLowerCase().includes(busca.toLowerCase()) ||
      p.medidasCor.toLowerCase().includes(busca.toLowerCase())
  );

  const custoNumerico = parseMoeda(valorCusto);
  const vendaNumerico = parseMoeda(valorVenda);
  const lucroPreview = Number((vendaNumerico - custoNumerico).toFixed(2));
  const margemPreview =
    custoNumerico > 0 ? Math.round(((vendaNumerico - custoNumerico) / custoNumerico) * 100) : 0;
  const temPrejuizo = custoNumerico > 0 && vendaNumerico > 0 && vendaNumerico < custoNumerico;

  const limparFormulario = () => {
    setProdutoEditando(null);
    setNome('');
    setMedidasCor('');
    setQuantidade('');
    setValorCusto('');
    setValorVenda('');
    setDescricao('');
    setAtivoCatalogo(true);
    setFotoBlob(null);
    setFotoPreview('');
  };

  const abrirModalNovo = () => {
    limparFormulario();
    setModalVisible(true);
  };

  const abrirModalEditar = (item) => {
    setProdutoEditando(item);
    setNome(item.nome || '');
    setMedidasCor(item.medidasCor || '');
    setQuantidade(String(item.quantidade ?? 0));
    setValorCusto(formatarNumeroParaInput(item.valorCusto));
    setValorVenda(formatarNumeroParaInput(item.valorVenda));
    setDescricao(item.descricao || '');
    setAtivoCatalogo(item.ativoCatalogo !== false);
    setFotoBlob(null);
    setFotoPreview(item.imagemUrl || '');
    setModalVisible(true);
  };

  const handleSelecionarFoto = async (event) => {
    const file = event?.target?.files?.[0];
    if (!file) return;

    try {
      const blobComprimido = await comprimirImagemWeb(file, 800, 0.75);
      const previewUrl = URL.createObjectURL(blobComprimido);
      setFotoBlob(blobComprimido);
      setFotoPreview(previewUrl);
    } catch (err) {
      Alert.alert('Erro na imagem', 'Não foi possível processar a foto selecionada.');
      console.error(err);
    } finally {
      // Permite selecionar/tirar a mesma foto novamente se necessário
      if (event?.target) event.target.value = '';
    }
  };

  const uploadFotoSupabase = async (blob) => {
    const fileName = `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from('produtos')
      .upload(fileName, blob, {
        contentType: 'image/jpeg',
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage.from('produtos').getPublicUrl(fileName);
    return data.publicUrl;
  };

  const handleSalvar = async () => {
    if (!nome.trim() || !medidasCor.trim() || !valorCusto.trim() || !valorVenda.trim()) {
      Alert.alert(
        'Campos obrigatórios',
        'Preencha modelo/item, medidas/cor, valor de custo e valor de venda.'
      );
      return;
    }

    if (vendaNumerico <= 0) {
      Alert.alert('Valor inválido', 'Informe um valor de venda maior que zero.');
      return;
    }

    try {
      setSalvando(true);
      let imagemUrl = produtoEditando ? produtoEditando.imagemUrl || '' : '';

      if (fotoBlob) {
        imagemUrl = await uploadFotoSupabase(fotoBlob);
      }

      if (produtoEditando) {
        await updateProduto({
          id: produtoEditando.id,
          codigo: produtoEditando.codigo,
          nome: nome.trim(),
          medidasCor: medidasCor.trim(),
          quantidade: parseInt(quantidade, 10) || 0,
          valorCusto: custoNumerico,
          valorVenda: vendaNumerico,
          descricao: descricao.trim(),
          ativoCatalogo,
          imagemUrl,
        });
      } else {
        await addProduto({
          nome,
          medidasCor,
          quantidade,
          valorCusto: custoNumerico,
          valorVenda: vendaNumerico,
          descricao,
          ativoCatalogo,
          imagemUrl,
        });
      }

      limparFormulario();
      setModalVisible(false);
    } catch (err) {
      console.error(err);
      Alert.alert('Erro ao salvar', err.message || 'Tente novamente.');
    } finally {
      setSalvando(false);
    }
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
    const valorVendaExibido = item.valorVenda > 0 ? item.valorVenda : 0;
    const margemItem =
      item.valorCusto > 0 && valorVendaExibido > 0
        ? Math.round(((valorVendaExibido - item.valorCusto) / item.valorCusto) * 100)
        : null;

    return (
      <View style={[styles.card, semEstoque && styles.cardZero]}>
        <View style={styles.cardTopRow}>
          {item.imagemUrl ? (
            <Image source={{ uri: item.imagemUrl }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <View style={styles.thumbPlaceholder}>
              <Ionicons name="image-outline" size={24} color="#9CA3AF" />
            </View>
          )}

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={styles.cardHeader}>
              <View style={styles.badgeCodigo}>
                <Text style={styles.badgeCodigoText}>{item.codigo}</Text>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {semEstoque ? (
                  <View style={styles.badgeAlerta}>
                    <Ionicons name="warning" size={12} color="#FFF" />
                    <Text style={styles.badgeAlertaText}>ZERADO</Text>
                  </View>
                ) : (
                  <Text style={styles.qtdText}>Qtd: {item.quantidade}</Text>
                )}

                <TouchableOpacity
                  style={styles.btnEditIcon}
                  onPress={() => abrirModalEditar(item)}
                  accessibilityLabel="Editar item"
                >
                  <Ionicons name="create-outline" size={16} color="#1E5631" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.btnDeleteIcon}
                  onPress={() => confirmarExclusaoItem(item)}
                  accessibilityLabel="Excluir item"
                >
                  <Ionicons name="trash-outline" size={16} color="#D90429" />
                </TouchableOpacity>
              </View>
            </View>

            <Text style={styles.produtoNome}>{item.nome}</Text>
            <Text style={styles.produtoDetalhes}>{item.medidasCor}</Text>
          </View>
        </View>

        <View style={styles.valoresRow}>
          <View>
            <Text style={styles.labelValor}>Custo</Text>
            <Text style={styles.valorCusto}>{formatCurrency(item.valorCusto)}</Text>
          </View>
          <View style={styles.dividerVertical} />
          <View>
            <Text style={styles.labelValor}>
              {margemItem !== null ? `Venda (${margemItem >= 0 ? '+' : ''}${margemItem}%)` : 'Venda'}
            </Text>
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

      <TouchableOpacity style={styles.fab} onPress={abrirModalNovo}>
        <Ionicons name="add" size={28} color="#FFF" />
        <Text style={styles.fabText}>Novo Item</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.modalTitle}>
                {produtoEditando ? `Editar Item (${produtoEditando.codigo})` : 'Cadastrar Item'}
              </Text>

              {Platform.OS === 'web' && (
                <View style={styles.fotoBox}>
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    style={{ display: 'none' }}
                    onChange={handleSelecionarFoto}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleSelecionarFoto}
                  />
                  {fotoPreview ? (
                    <Image source={{ uri: fotoPreview }} style={styles.fotoPreview} />
                  ) : (
                    <View style={styles.fotoPlaceholder}>
                      <Ionicons name="camera-outline" size={28} color="#1E5631" />
                      <Text style={styles.fotoPlaceholderText}>Foto comprimida (~80KB)</Text>
                    </View>
                  )}
                  <View style={styles.fotoButtonsRow}>
                    <TouchableOpacity
                      style={[styles.btnEscolherFoto, styles.btnTirarFoto]}
                      onPress={() => cameraInputRef.current?.click()}
                    >
                      <Ionicons name="camera-outline" size={18} color="#FFF" />
                      <Text style={styles.btnTirarFotoText}>Tirar Foto</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.btnEscolherFoto}
                      onPress={() => fileInputRef.current?.click()}
                    >
                      <Ionicons name="cloud-upload-outline" size={18} color="#1E5631" />
                      <Text style={styles.btnEscolherFotoText}>
                        {fotoPreview ? 'Trocar (Galeria)' : 'Galeria'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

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

              <Text style={styles.inputLabel}>Descrição para o Catálogo (Opcional)</Text>
              <TextInput
                style={[styles.input, { height: 68, paddingTop: 10, textAlignVertical: 'top' }]}
                placeholder="Ex: Feito em tear manual, 100% algodão, lavável..."
                multiline
                value={descricao}
                onChangeText={setDescricao}
              />

              <Text style={styles.inputLabel}>
                {produtoEditando ? 'Quantidade em Estoque' : 'Qtd. Inicial'}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="0"
                keyboardType="numeric"
                value={quantidade}
                onChangeText={setQuantidade}
              />

              <View style={styles.rowInputs}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.inputLabel}>Valor de Custo (R$) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="0,00"
                    keyboardType="decimal-pad"
                    value={valorCusto}
                    onChangeText={setValorCusto}
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.inputLabel}>Valor de Venda (R$) *</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="0,00"
                    keyboardType="decimal-pad"
                    value={valorVenda}
                    onChangeText={setValorVenda}
                  />
                </View>
              </View>

              {custoNumerico > 0 && vendaNumerico > 0 && (
                <View style={[styles.previewBox, temPrejuizo && styles.previewBoxAlerta]}>
                  <Text style={[styles.previewLabel, temPrejuizo && styles.previewTextAlerta]}>
                    {temPrejuizo ? 'Atenção (abaixo do custo):' : 'Lucro estimado:'}
                  </Text>
                  <Text style={[styles.previewValue, temPrejuizo && styles.previewTextAlerta]}>
                    {formatCurrency(lucroPreview)} ({margemPreview >= 0 ? '+' : ''}
                    {margemPreview}%)
                  </Text>
                </View>
              )}

              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>Exibir no catálogo online</Text>
                <Switch
                  value={ativoCatalogo}
                  onValueChange={setAtivoCatalogo}
                  trackColor={{ false: '#D1D5DB', true: '#A7F3D0' }}
                  thumbColor={ativoCatalogo ? '#1E5631' : '#9CA3AF'}
                />
              </View>

              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalBtn, styles.btnCancelar]}
                  onPress={() => {
                    limparFormulario();
                    setModalVisible(false);
                  }}
                  disabled={salvando}
                >
                  <Text style={styles.btnCancelarText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalBtn, styles.btnSalvar]}
                  onPress={handleSalvar}
                  disabled={salvando}
                >
                  {salvando ? (
                    <ActivityIndicator color="#FFF" size="small" />
                  ) : (
                    <Text style={styles.btnSalvarText}>
                      {produtoEditando ? 'Salvar Alterações' : 'Salvar Item'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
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
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: 10,
    backgroundColor: '#E5E7EB',
  },
  thumbPlaceholder: {
    width: 68,
    height: 68,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  badgeCodigo: {
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeCodigoText: { color: '#1E5631', fontWeight: 'bold', fontSize: 11 },
  badgeAlerta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#D90429',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 3,
  },
  badgeAlertaText: { color: '#FFF', fontWeight: 'bold', fontSize: 10 },
  qtdText: { fontWeight: 'bold', color: '#1E5631', fontSize: 13 },
  btnEditIcon: {
    backgroundColor: '#E8F3EE',
    padding: 5,
    borderRadius: 7,
  },
  btnDeleteIcon: {
    backgroundColor: '#FEE2E2',
    padding: 5,
    borderRadius: 7,
  },
  produtoNome: { fontSize: 15, fontWeight: 'bold', color: '#1F2937' },
  produtoDetalhes: { fontSize: 13, color: '#6B7280', marginTop: 2 },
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
  modalContent: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
    maxHeight: '90%',
  },
  modalTitle: { fontSize: 18, fontWeight: 'bold', color: '#1E5631', marginBottom: 14 },
  fotoBox: {
    alignItems: 'center',
    marginBottom: 14,
    padding: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#1E5631',
    borderRadius: 12,
    backgroundColor: '#F4F8F5',
  },
  fotoPreview: {
    width: 110,
    height: 110,
    borderRadius: 10,
    marginBottom: 10,
  },
  fotoPlaceholder: {
    alignItems: 'center',
    marginBottom: 8,
  },
  fotoPlaceholderText: {
    fontSize: 12,
    color: '#4B5563',
    marginTop: 4,
  },
  fotoButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  btnEscolherFoto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E8F3EE',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  btnEscolherFotoText: { color: '#1E5631', fontWeight: 'bold', fontSize: 13 },
  btnTirarFoto: {
    backgroundColor: '#1E5631',
  },
  btnTirarFotoText: { color: '#FFF', fontWeight: 'bold', fontSize: 13 },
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
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  switchLabel: { fontSize: 14, fontWeight: '600', color: '#374151' },
  previewBox: {
    backgroundColor: '#E8F3EE',
    padding: 12,
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  previewBoxAlerta: {
    backgroundColor: '#FEE2E2',
  },
  previewLabel: { fontSize: 13, color: '#1E5631', fontWeight: '600' },
  previewValue: { fontSize: 15, fontWeight: 'bold', color: '#1E5631' },
  previewTextAlerta: { color: '#D90429' },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  modalBtn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 8 },
  btnCancelar: { backgroundColor: '#E5E7EB' },
  btnCancelarText: { color: '#374151', fontWeight: '600' },
  btnSalvar: { backgroundColor: '#1E5631', minWidth: 130, alignItems: 'center' },
  btnSalvarText: { color: '#FFF', fontWeight: 'bold' },
});
