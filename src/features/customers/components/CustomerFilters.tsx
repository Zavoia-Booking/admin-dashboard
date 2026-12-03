import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { GatedButton } from "../../../shared/components/common/subscription/GatedButton";
import { SearchInput } from "../../../shared/components/common/SearchInput";

interface CustomerFiltersProps {
  onSearchChange: (value: string) => void;
  onAddClick: () => void;
  addDisabled: boolean;
}

export const CustomerFilters: FC<CustomerFiltersProps> = ({
  onSearchChange,
  onAddClick,
  addDisabled,
}) => {
  const text = useTranslation("customers").t;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2 items-center">
        <SearchInput
          className="flex-1"
          placeholder={text("filters.searchPlaceholder")}
          onDebouncedChange={onSearchChange}
        />
        <GatedButton
          type="button"
          size="sm"
          rounded="full"
          className="h-9 !px-4 md:h-11 md:px-5 md:!min-w-52 md:px-6 font-semibold group active:scale-95 transition-transform shrink-0"
          onClick={onAddClick}
          disabled={addDisabled}
        >
          <Plus className="h-4 w-4 md:h-5 md:w-5" />
          <span className="">{text("page.actions.addCustomer")}</span>
        </GatedButton>
      </div>
    </div>
  );
};

