import { StatusBadge } from './Layout';

const BatchCard = ({ batch, onClick, showActions = false, onToggleSale, onUpdatePrice }) => {
  const available = batch.total_quantity - (batch.sold_quantity || 0);
  const progress = batch.total_quantity > 0 ? ((batch.sold_quantity || 0) / batch.total_quantity * 100) : 0;

  return (
    <div 
      className={`card p-5 hover:shadow-md transition-all cursor-pointer ${
        batch.status === 'clearance' ? 'border-orange-200 bg-orange-50/30' : ''
      }`}
      onClick={onClick}
    >
      <div className="flex justify-between items-start mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">{batch.category === '榴莲' ? '🥭' : batch.category === '山竹' ? '🍇' : '🍎'}</span>
            <h3 className="text-lg font-semibold text-gray-900">{batch.category}</h3>
            <StatusBadge status={batch.status} />
          </div>
          <p className="text-sm text-gray-500 mt-1">{batch.origin} · 到岸 {batch.arrival_date}</p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold text-primary-600">¥{batch.current_price}</p>
          <p className="text-xs text-gray-400">成本 ¥{batch.cost_price}/箱</p>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-gray-500">库存</span>
          <span className="font-medium">
            {available} / {batch.total_quantity} 箱
          </span>
        </div>
        
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div 
            className={`h-2 rounded-full transition-all ${
              batch.status === 'clearance' ? 'bg-orange-500' : 'bg-primary-500'
            }`}
            style={{ width: `${progress}%` }}
          ></div>
        </div>

        <div className="flex justify-between text-sm">
          <span className="text-gray-500">保鲜期</span>
          <span className={`font-medium ${
            batch.remaining_shelf_life <= 3 ? 'text-red-600' : 
            batch.remaining_shelf_life <= 7 ? 'text-orange-600' : 'text-gray-700'
          }`}>
            还剩 {batch.remaining_shelf_life} 天
          </span>
        </div>

        {batch.importer_name && (
          <div className="flex justify-between text-sm">
            <span className="text-gray-500">供应商</span>
            <span className="font-medium text-gray-700">{batch.importer_name}</span>
          </div>
        )}
      </div>

      {showActions && (
        <div className="mt-4 pt-4 border-t border-gray-100 flex gap-2" onClick={(e) => e.stopPropagation()}>
          <button
            className={`flex-1 btn text-sm ${batch.is_on_sale ? 'btn-secondary' : 'btn-success'}`}
            onClick={() => onToggleSale(batch.id, !batch.is_on_sale)}
          >
            {batch.is_on_sale ? '下架' : '上架'}
          </button>
          <button
            className="flex-1 btn btn-primary text-sm"
            onClick={() => onUpdatePrice(batch)}
          >
            调价
          </button>
        </div>
      )}

      {batch.status === 'clearance' && (
        <div className="mt-3 bg-orange-100 text-orange-700 px-3 py-2 rounded-lg text-sm flex items-center gap-2">
          <span>🔥</span>
          <span>临近保鲜期，已自动降价20%促销</span>
        </div>
      )}
    </div>
  );
};

export default BatchCard;
