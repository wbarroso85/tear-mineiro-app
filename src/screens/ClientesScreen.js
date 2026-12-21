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
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../context/StoreContext';

export default function ClientesScreen({ navigation }) {
  const { clientes, pedidos, addCliente, updateCliente, deleteCliente } = useStore();
  const [busca, setBusca] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [clienteEmEdicao, setClienteEmEdicao] = useState(null);
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [observacao, setObservacao] = useState('');

  const clientesFiltrados = clientes.filter(
    (c) =>
      c.nome.toLowerCase().includes(busca.toLowerCase()) ||
      c.telefone.includes(busca) ||
      (c.codigo && c.codigo.toLowerCase().includes(busca.toLowerCase())) ||
      (c.observacao && c.observacao.toLowerCase().includes(busca.toLowerCase()))
  );

  const abrirWhatsApp = (telefoneRaw, nomeCliente) => {
    const numeros = telefoneRaw.replace(/\D/g, '');
    if (!numeros) {
      Alert.alert('Telefone inválido', 'Este cliente não possui um número válido.');
      return;
    }
    const numeroComDDI = numeros.startsWith('55') ? numeros : `55${numeros}`;
    const msg = encodeURIComponent(`Olá ${nomeCliente}, tudo bem?`);
    const url = `https://wa.me/${numeroComDDI}?text=${msg}`;

    Linking.openURL(url).catch(() =>
      Alert.alert('Erro', 'Não foi possível abrir o WhatsApp no aparelho.')
    );
  };

  const abrirModalNovoCliente = () => {
    setClienteEmEdicao(null);
    setNome('');
    setTelefone('');
    setObservacao('');
    setModalVisible(true);
  };

  const abrirModalEditarCliente = (cliente) => {
    setClienteEmEdicao(cliente);
    setNome(cliente.nome || '');
    setTelefone(cliente.telefone || '');
    setObservacao(cliente.observacao || '');
    setModalVisible(true);
  };

  const fecharModal = () => {
    setModalVisible(false);
    setClienteEmEdicao(null);
    setNome('');
    setTelefone('');
    setObservacao('');
  };

  const handleSalvarCliente = async () => {
    if (!nome.trim() || !telefone.trim()) {
      Alert.alert('Campos obrigatórios', 'Informe o nome e o telefone do cliente.');
      return;
    }

    if (clienteEmEdicao) {
      await updateCliente({
        ...clienteEmEdicao,
        nome: nome.trim(),
        telefone: telefone.trim(),
        observacao: observacao.trim(),
      });
    } else {
      await addCliente({ nome, telefone, observacao });
    }

    fecharModal();
  };

  const confirmarExclusaoCliente = (cliente) => {
    const pedidosDoCliente = pedidos.filter((p) => p.clienteId === cliente.id);
    const avisoPedidos =
      pedidosDoCliente.length > 0
        ? `\n\nAtenção: este cliente possui ${pedidosDoCliente.length} pedido(s) no histórico.`
        : '';

    const msg = `Deseja excluir o cliente ${cliente.nome}?${avisoPedidos}`;

    if (Platform.OS === 'web') {
      if (window.confirm(msg)) {
        deleteCliente(cliente.id);
      }
      return;
    }

    Alert.alert('Excluir Cliente', msg, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => deleteCliente(cliente.id),
      },
    ]);
  };

  const renderItem = ({ item }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => navigation.navigate('ClienteDetalhes', { cliente: item })}
    >
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text style={styles.codigo}>{item.codigo}</Text>
        <Text style={styles.nome}>{item.nome}</Text>
        <Text style={styles.telefone}>{item.telefone}</Text>
        {item.observacao ? (
          <Text style={styles.observacaoText} numberOfLines={2}>
            Obs: {item.observacao}
          </Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <TouchableOpacity
          style={styles.btnWhatsapp}
          onPress={() => abrirWhatsApp(item.telefone, item.nome)}
        >
          <Ionicons name="logo-whatsapp" size={18} color="#FFF" />
          <Text style={styles.btnWhatsappText}>WhatsApp</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.btnEditIcon}
          onPress={() => abrirModalEditarCliente(item)}
        >
          <Ionicons name="create-outline" size={19} color="#1E5631" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.btnDeleteIcon}
          onPress={() => confirmarExclusaoCliente(item)}
        >
          <Ionicons name="trash-outline" size={19} color="#D90429" />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.searchContainer}>
        <Ionicons name="search" size={20} color="#666" />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar por nome, telefone ou observação..."
          value={busca}
          onChangeText={setBusca}
        />
      </View>

      <FlatList
        data={clientesFiltrados}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={
          <Text style={styles.emptyText}>Nenhum cliente cadastrado.</Text>
        }
      />

      <TouchableOpacity style={styles.fab} onPress={abrirModalNovoCliente}>
        <Ionicons name="person-add" size={22} color="#FFF" />
        <Text style={styles.fabText}>Novo Cliente</Text>
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {clienteEmEdicao ? 'Editar Cliente' : 'Cadastro Rápido de Cliente'}
            </Text>

            <Text style={styles.label}>Nome Completo *</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Maria Aparecida"
              value={nome}
              onChangeText={setNome}
            />

            <Text style={styles.label}>Telefone / WhatsApp (com DDD) *</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: 67999998888"
              keyboardType="phone-pad"
              value={telefone}
              onChangeText={setTelefone}
            />

            <Text style={styles.label}>Observação (opcional)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Ex: Indicada pela Dona Ana, prefere tons neutros..."
              value={observacao}
              onChangeText={setObservacao}
              multiline
              numberOfLines={3}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.btn, styles.btnCancel]}
                onPress={fecharModal}
              >
                <Text style={styles.btnCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, styles.btnSave]}
                onPress={handleSalvarCliente}
              >
                <Text style={styles.btnSaveText}>
                  {clienteEmEdicao ? 'Salvar Alterações' : 'Salvar Cliente'}
                </Text>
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
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
  },
  codigo: { fontSize: 12, fontWeight: 'bold', color: '#1E5631' },
  nome: { fontSize: 16, fontWeight: 'bold', color: '#1F2937', marginVertical: 2 },
  telefone: { fontSize: 14, color: '#6B7280' },
  observacaoText: {
    fontSize: 12,
    color: '#4B5563',
    fontStyle: 'italic',
    marginTop: 4,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  btnWhatsapp: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#25D366',
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 8,
    gap: 4,
  },
  btnWhatsappText: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  btnEditIcon: {
    backgroundColor: '#E8F3EE',
    padding: 8,
    borderRadius: 8,
  },
  btnDeleteIcon: {
    backgroundColor: '#FEE2E2',
    padding: 8,
    borderRadius: 8,
  },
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
    gap: 8,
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
  label: { fontSize: 13, fontWeight: '600', color: '#374151', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
    fontSize: 15,
  },
  textArea: {
    height: 76,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  btn: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 8 },
  btnCancel: { backgroundColor: '#E5E7EB' },
  btnCancelText: { color: '#374151', fontWeight: '600' },
  btnSave: { backgroundColor: '#1E5631' },
  btnSaveText: { color: '#FFF', fontWeight: 'bold' },
});
