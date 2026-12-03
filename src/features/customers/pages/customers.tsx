import { useState, useEffect, useRef, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { AppLayout } from '../../../shared/components/layouts/app-layout';
import { UserCircle, Plus, Mail, Phone, Edit } from 'lucide-react';
import { Badge } from '../../../shared/components/ui/badge';
import AddCustomerSlider from '../components/AddCustomerSlider';
import EditCustomerSlider from '../components/EditCustomerSlider';
import CustomerDetailsPopup from '../components/CustomerDetailsPopup';
import CustomerHistorySlider from '../components/CustomerHistorySlider';
import { CustomerFilters } from '../components/CustomerFilters';
import { listCustomersAction, fetchCustomerByIdAction, clearCurrentCustomerAction, mergeCustomerAction } from '../actions';
import {
    getAllCustomersSelector,
    getCustomersListErrorSelector,
    getCustomersLoadingSelector,
    getCustomersPaginationSelector,
    getCurrentCustomerSelector,
    getIsFetchingCustomerSelector,
    getIsMergingCustomerSelector,
} from '../selectors';
import { ErrorState } from '../../../shared/components/common/ErrorState';
import { ItemCard } from '../../../shared/components/common/ItemCard';
import { PersonAvatar } from '../../../shared/components/common/PersonAvatar';
import { highlightMatches as highlight } from '../../../shared/utils/highlight';
import { EmptyState } from '../../../shared/components/common/EmptyState';
import CustomersListSkeleton from '../components/CustomersListSkeleton';
import BusinessSetupGate from '../../../shared/components/guards/BusinessSetupGate';
import TrialBanner from '../../teamMembers/components/TrialBanner';

export default function CustomersPage() {
  const dispatch = useDispatch();
  const text = useTranslation("customers").t;
  const [isAddCustomerSliderOpen, setIsAddCustomerSliderOpen] = useState(false);
  const [isEditCustomerSliderOpen, setIsEditCustomerSliderOpen] = useState(false);
  const [isDetailsPopupOpen, setIsDetailsPopupOpen] = useState(false);
  const [isHistorySliderOpen, setIsHistorySliderOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const customers = useSelector(getAllCustomersSelector);
  const isLoading = useSelector(getCustomersLoadingSelector);
  const pagination = useSelector(getCustomersPaginationSelector);
  const customersListError = useSelector(getCustomersListErrorSelector);
  const currentCustomer = useSelector(getCurrentCustomerSelector);
  const isFetchingCustomer = useSelector(getIsFetchingCustomerSelector);
  const isMerging = useSelector(getIsMergingCustomerSelector);
  const wasMergingRef = useRef(false);
  
  const [searchTerm, setSearchTerm] = useState<string | null>(null);
  const [displayedSearch, setDisplayedSearch] = useState({ pagination, term: '', hasResult: false });
  const activeSearchTerm = searchTerm ?? '';

  const requestCustomers = useCallback((search: string) => {
    dispatch(listCustomersAction.request({
      search: search || undefined,
      filters: [],
      pagination: { offset: 0, limit: 20 }
    }));
  }, [dispatch]);

  useEffect(() => {
    requestCustomers('');
  }, [requestCustomers]);

  const handleSearchChange = (search: string) => {
    if (search === activeSearchTerm) return;
    setSearchTerm(search);
    requestCustomers(search);
  };

  // A list response replaces pagination and results together. Mutation loading
  // also changes isLoading, so it cannot identify a completed list response.
  if (displayedSearch.pagination !== pagination) {
    setDisplayedSearch({ pagination, term: activeSearchTerm, hasResult: pagination !== null });
  }
  const displayedSearchTerm = displayedSearch.term;

  const showListError = !!customersListError && (!displayedSearch.hasResult || customers.length === 0);
  const showInitialSkeleton = !displayedSearch.hasResult && searchTerm === null && !showListError;

  useEffect(() => {
    if (isMerging) {
      wasMergingRef.current = true;
    } else if (wasMergingRef.current) {
      wasMergingRef.current = false;
      if (selectedCustomerId) {
        dispatch(fetchCustomerByIdAction.request({ id: selectedCustomerId }));
      }
    }
  }, [isMerging]);

  const currentCustomerId = currentCustomer?.id;
  const currentCustomerStatus = currentCustomer?.status;
  const mergedIntoCustomerId = currentCustomer?.mergedIntoCustomerId ?? null;

  useEffect(() => {
    if (currentCustomerStatus !== 'merged' || mergedIntoCustomerId == null) return;
    if (mergedIntoCustomerId === currentCustomerId) return;

    setSelectedCustomerId(mergedIntoCustomerId);
    dispatch(fetchCustomerByIdAction.request({ id: mergedIntoCustomerId }));
  }, [currentCustomerId, currentCustomerStatus, mergedIntoCustomerId, dispatch]);

  const handleCustomerClick = (customerId: number) => {
    setSelectedCustomerId(customerId);
    setIsDetailsPopupOpen(true);
    dispatch(fetchCustomerByIdAction.request({ id: customerId }));
  };

  const handleCloseDetailsPopup = () => {
    setIsDetailsPopupOpen(false);
    setIsHistorySliderOpen(false);
    setSelectedCustomerId(null);
    dispatch(clearCurrentCustomerAction());
  };

  const handleEditFromPopup = () => {
    setIsEditCustomerSliderOpen(true);
  };

  const handleCloseEditSlider = useCallback(() => {
    setIsEditCustomerSliderOpen(false);
  }, []);

  const highlightMatches = (text: string) => {
    return highlight(text, displayedSearchTerm);
  };

  const filteredCustomers = customers;

  return (
    <AppLayout>
      <BusinessSetupGate>
      <div className="space-y-6">
          <div className="mb-4 w-full border-b border-border-strong hidden md:block">
            <h1 className="px-4 pb-3 text-sm font-medium text-foreground md:text-2xl">
              {text("page.title")}
            </h1>
          </div>

          {/* Trial Banner */}
          <TrialBanner />

          <CustomerFilters
            onSearchChange={handleSearchChange}
            onAddClick={() => setIsAddCustomerSliderOpen(true)}
            addDisabled={isLoading || showInitialSkeleton || showListError}
          />

          <div
            aria-busy={isLoading}
            inert={isLoading}
            onClickCapture={isLoading ? (event) => {
              event.preventDefault();
              event.stopPropagation();
            } : undefined}
          >
            {showInitialSkeleton ? (
              <CustomersListSkeleton />
            ) : showListError ? (
              <ErrorState
                variant="page"
                body={customersListError}
                onRetry={() => requestCustomers(activeSearchTerm)}
              />
            ) : !displayedSearch.hasResult ? null : filteredCustomers.length === 0 ? (
          <EmptyState
            title={displayedSearchTerm
              ? text("page.emptyState.noResults")
              : text("page.emptyState.noCustomers")}
            description={displayedSearchTerm
              ? text("page.emptyState.noResultsDescription")
              : text("page.emptyState.noCustomersDescription")}
            icon={UserCircle}
            actionButton={!displayedSearchTerm ? {
              label: text("page.actions.addCustomer"),
              onClick: () => setIsAddCustomerSliderOpen(true),
              icon: Plus,
              gated: true,
            } : undefined}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-2">
            {filteredCustomers.map((customer) => {
              // filter(Boolean) — lastName is null for first-name-only customers;
              // naive interpolation would render "Test null".
              const displayName = [customer.firstName, customer.lastName].filter(Boolean).join(' ');

              const thumbnail = (
                <PersonAvatar
                  id={customer.id ?? customer.email ?? ''}
                  firstName={customer.firstName}
                  lastName={customer.lastName}
                  profileImage={customer.profileImage}
                  className="h-12 w-12"
                  initialsClassName="text-sm font-medium"
                />
              );

              const customContent = (
                <div className="flex flex-col gap-1 mt-1">
                  {customer.email && (
                    <div className="flex items-center gap-2 text-sm text-foreground-2">
                      <Mail className="h-3.5 w-3.5 flex-shrink-0" />
                      <span className="truncate">{highlightMatches(customer.email)}</span>
                    </div>
                  )}
                  {customer.phone && (
                    <div className="flex items-center gap-2 text-sm text-foreground-2">
                      <Phone className="h-3.5 w-3.5 flex-shrink-0" />
                      <span className="truncate">{customer.phone}</span>
                    </div>
                  )}
                  {customer.hasConflict && (
                    <div className="mt-0.5">
                      <Badge className="whitespace-nowrap border-primary/20 bg-primary/5 text-primary hover:bg-primary/10">
                        <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />
                        {text("page.badges.duplicate")}
                      </Badge>
                    </div>
                  )}
                </div>
              );

              const actions = [{
                icon: Edit,
                label: text("page.actionsLabel.editCustomer"),
                onClick: (e: React.MouseEvent) => {
                  e.stopPropagation();
                  handleCustomerClick(customer.id);
                },
              }];

              return (
                <ItemCard
                  key={customer.id}
                  title={highlightMatches(displayName)}
                  customContent={customContent}
                  actions={actions}
                  thumbnail={thumbnail}
                  onClick={() => handleCustomerClick(customer.id)}
                />
              );
              })}
            </div>
            )}
          </div>

      <AddCustomerSlider
        isOpen={isAddCustomerSliderOpen}
        onClose={() => setIsAddCustomerSliderOpen(false)}
      />

      <CustomerDetailsPopup
        isOpen={isDetailsPopupOpen}
        onClose={handleCloseDetailsPopup}
        customer={currentCustomer}
        isLoading={isFetchingCustomer && !currentCustomer}
        onEdit={handleEditFromPopup}
        onViewHistory={() => setIsHistorySliderOpen(true)}
        onMerge={() => {
          if (currentCustomer) {
            dispatch(mergeCustomerAction.request({ sourceId: currentCustomer.id }));
          }
        }}
        isMerging={isMerging}
        hasOverlayOpen={isHistorySliderOpen || isEditCustomerSliderOpen}
      />

      <CustomerHistorySlider
        isOpen={isHistorySliderOpen}
        onClose={() => setIsHistorySliderOpen(false)}
        customerId={selectedCustomerId}
        customer={currentCustomer?.id === selectedCustomerId ? currentCustomer : null}
        elevated={isDetailsPopupOpen}
      />

      <EditCustomerSlider
        isOpen={isEditCustomerSliderOpen}
        onClose={handleCloseEditSlider}
        customerId={selectedCustomerId}
        elevated={isDetailsPopupOpen}
      />
      </div>
      </BusinessSetupGate>
    </AppLayout>
  );
}
