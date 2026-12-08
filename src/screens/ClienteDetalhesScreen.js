import React from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import { useStore } from '../context/StoreContext';
import { formatCurrency, formatDateBR } from '../utils/formatters';

export default function ClienteDetalhesScreen({ route }) {
  const { cliente } = route.params;
  const { pedidos } = useStore();

  const historicoCompras = pedidos.filter((p) => p.clienteId === cliente.id);

  const renderPedido = ({ item }) => {
    const pago = item.statusPagamento !== 'Parcelado (Em aberto)';

    return (
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.pedidoCodigo}>{item.codigo}</Text>
          <Text style={styles.data}>{formatDateBR(item.dataISO)}</Text>
        </View>

        <View style={styles.itensBox}>
          {item.itens.map((prod, idx) => (
            <Text key={idx} style={styles.itemText}>
              • {prod.quantidade}x {prod.nome} ({prod.medidasCor}) —{' '}
              {formatCurrency(prod.valorUnitario * prod.quantidade)}
            </Text>
          ))}
        </View>

        <View style={styles.footerCard}>
          <Text style={styles.totalText}>Total: {formatCurrency(item.total)}</Text>
          <View style={[styles.badgeStatus, pago ? styles.badgePago : styles.badgeAberto]}>
            <Text style={styles.badgeStatusText}>{item.statusPagamento}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerCliente}>
        <Text style={styles.clienteCodigo}>{cliente.codigo}</Text>
        <Text style={styles.clienteNome}>{cliente.nome}</Text>
        <Text style={styles.clienteTel}>{cliente.telefone}</Text>
        {cliente.observacao ? (
          <View style={styles.obsBox}>
            <Text style={styles.obsLabel}>Observação:</Text>
            <Text style={styles.obsContent}>{cliente.observacao}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>
        Histórico de Itens Comprados ({historicoCompras.length})
      </Text>

      <FlatList
        data={historicoCompras}
        keyExtractor={(item) => item.id}
        renderItem={renderPedido}
        ListEmptyComponent={
          <Text style={styles.emptyText}>Este cliente ainda não realizou compras.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F4F6F5', padding: 14 },
  headerCliente: {
    backgroundColor: '#1E5631',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  clienteCodigo: { color: '#A7F3D0', fontWeight: 'bold', fontSize: 12 },
  clienteNome: { color: '#FFF', fontSize: 20, fontWeight: 'bold', marginVertical: 2 },
  clienteTel: { color: '#D1FAE5', fontSize: 14 },
  obsBox: {
    marginTop: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
    padding: 10,
    borderRadius: 8,
  },
  obsLabel: { color: '#A7F3D0', fontSize: 11, fontWeight: 'bold' },
  obsContent: { color: '#FFF', fontSize: 13, marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#1F2937', marginBottom: 10 },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    elevation: 2,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  pedidoCodigo: { fontWeight: 'bold', color: '#1E5631' },
  data: { color: '#6B7280', fontSize: 13 },
  itensBox: {
    backgroundColor: '#F9FAFB',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10,
  },
  itemText: { fontSize: 13, color: '#374151', marginBottom: 4 },
  footerCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalText: { fontSize: 15, fontWeight: 'bold', color: '#111827' },
  badgeStatus: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgePago: { backgroundColor: '#D1FAE5' },
  badgeAberto: { backgroundColor: '#FEF3C7' },
  badgeStatusText: { fontSize: 12, fontWeight: 'bold', color: '#1F2937' },
  emptyText: { textAlign: 'center', color: '#6B7280', marginTop: 30 },
});
